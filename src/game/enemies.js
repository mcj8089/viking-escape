/**
 * 敌人与 BOSS
 * ------------------------------------------------------------------
 * 敌人全部有完整的出场/前摇/受击/死亡状态，不是站桩靶子：
 *   goblin  近战哥布林：贴近后举刀劈砍，有前摇
 *   archer  弓箭手：保持距离，抛物线预判射击
 *   bomber  飞行炸弹兵：空中投弹，炸弹落地延时爆炸
 *   plant   食人花：静止，玩家靠近才咬
 *   boss    独眼巨人督军：砸地冲击波 / 投石 / 冲锋，半血进入狂暴
 */
import { GAME_CONFIG } from '../../config/game.config.js';
import { difficultyAt } from '../../config/levels.js';

const E = GAME_CONFIG.enemies;
let uid = 1;

export class Enemy {
  constructor(type, x, groundY, { hpScale = 1, facingRight = false } = {}) {
    const base = E[type] || E.goblin;
    this.id = uid++;
    this.type = type;
    this.x = x;
    this.groundY = groundY;
    this.maxHp = Math.round(base.hp * hpScale);
    this.hp = this.maxHp;
    this.speed = base.speed;
    this.damage = base.damage;
    this.scoreValue = base.score;
    this.dropChance = base.drop;
    this.drawH = this._drawH(type);
    this.facingRight = facingRight;
    this.walkPhase = Math.random();
    this.seed = Math.random() * 6.28;
    this.hurtFlash = 0;
    this.dying = false;
    this.deathTimer = 0;
    this.attackCd = 0.6 + Math.random() * 0.8;
    this.state = 'idle';
    this.stateTimer = 0;
    this.windup = 0;
    this.vy = 0;
    this.bombTimer = 2 + Math.random();
    this.remove = false;
    this.contactCd = 0;
  }

  _drawH(type) {
    switch (type) {
      case 'goblin': return 205;
      case 'archer': return 200;
      case 'bomber': return 170;
      case 'plant': return 210;
      default: return 200;
    }
  }

  box() {
    return {
      x: this.x - this.drawH * 0.28,
      y: this.groundY - this.drawH * 0.92,
      w: this.drawH * 0.56,
      h: this.drawH * 0.92,
    };
  }

  takeDamage(amount, fx, onKill) {
    if (this.dying) return false;
    this.hp -= amount;
    this.hurtFlash = 0.16;
    if (fx) fx.text(this.x, this.groundY - this.drawH * 0.95, `-${Math.round(amount)}`, {
      color: '#ffe9a8', size: 40, life: 0.75,
    });
    if (this.hp <= 0) {
      this.hp = 0;
      this.dying = true;
      this.deathTimer = 0;
      if (fx) {
        fx.explosion(this.x, this.groundY - this.drawH * 0.5, { scale: 0.55 });
        fx.dust(this.x, this.groundY, { scale: 1.1, count: 3 });
      }
      if (onKill) onKill(this);
      return true;
    }
    return false;
  }

  update(dt, ctx) {
    const { player, fx, spawnProjectile, cameraShake, sfx } = ctx;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);

    if (this.dying) {
      this.deathTimer += dt;
      if (this.deathTimer > 0.4) this.remove = true;
      return;
    }

    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    const dirToPlayer = dx > 0 ? 1 : -1;
    this.facingRight = dx > 0;

    if (this.type === 'goblin') {
      if (dist > 118) {
        this.x += dirToPlayer * this.speed * dt;
        this.walkPhase = (this.walkPhase + dt * 2.4) % 1;
        this.state = 'walk';
      } else {
        this.state = 'attack';
        if (this.attackCd <= 0) {
          this.attackCd = 1.5;
          this.windup = 0.3;          // 举刀前摇，给玩家反应时间
        }
      }
      // 前摇结束才判定，用计时器而不是 setTimeout，暂停/重开不会误触发
      if (this.windup > 0) {
        this.windup -= dt;
        if (this.windup <= 0) {
          const d2 = Math.abs(player.x - this.x);
          if (d2 < 175 && Math.abs(player.feetY - this.groundY) < 230) {
            player.takeDamage(this.damage, dirToPlayer, fx, sfx);
            ctx.state.breakCombo();
          }
          if (sfx) sfx('hit', { volume: 0.35, rate: 1.2 });
        }
      }
    } else if (this.type === 'archer') {
      // 保持 480~900 距离
      if (dist < 460) {
        this.x -= dirToPlayer * this.speed * dt;
        this.walkPhase = (this.walkPhase + dt * 2) % 1;
      } else if (dist > 980) {
        this.x += dirToPlayer * this.speed * 0.6 * dt;
      }
      this.state = dist < 1100 ? 'aim' : 'idle';
      if (this.attackCd <= 0 && dist < 1150) {
        this.attackCd = 2.2;
        const ox = this.x + dirToPlayer * 40;
        const oy = this.groundY - this.drawH * 0.62;
        const targetY = player.feetY - player.hitH * 0.55;
        const vx = dirToPlayer * 620;
        const flight = Math.max(0.35, Math.abs((player.x - ox) / vx));
        const vy = (targetY - oy) / flight + 0.5 * 700 * flight;
        spawnProjectile({
          kind: 'arrow', x: ox, y: oy, vx, vy, gravity: 700,
          damage: this.damage, owner: 'enemy', drawH: 40, life: 3,
        });
        if (sfx) sfx('arrow', { volume: 0.4 });
      }
    } else if (this.type === 'bomber') {
      this.x += dirToPlayer * this.speed * dt * 0.8;
      this.bombTimer -= dt;
      this.state = 'fly';
      if (this.bombTimer <= 0 && dist < 900) {
        this.bombTimer = 2.6;
        spawnProjectile({
          kind: 'bomb', x: this.x, y: this.groundY - this.drawH * 0.55,
          vx: -60, vy: 40, gravity: 900, damage: this.damage + 6,
          owner: 'enemy', drawH: 66, life: 4, fuse: 1.1,
        });
      }
    } else if (this.type === 'plant') {
      this.state = dist < 190 ? 'bite' : 'idle';
      if (dist < 175 && this.attackCd <= 0) {
        this.attackCd = 1.9;
        if (Math.abs(player.feetY - this.groundY) < 180) {
          player.takeDamage(this.damage, dirToPlayer, fx, sfx);
          ctx.state.breakCombo();
        }
      }
    }
  }
}

export class Boss {
  constructor(x, groundY, { hpScale = 1 } = {}) {
    const b = E.boss;
    this.id = uid++;
    this.type = 'boss';
    this.x = x;
    this.groundY = groundY;
    this.maxHp = Math.round(b.hp * hpScale);
    this.hp = this.maxHp;
    this.speed = b.speed;
    this.damage = b.damage;
    this.scoreValue = b.score;
    this.drawH = 520;
    this.facingRight = false;
    this.hurtFlash = 0;
    this.dying = false;
    this.deathTimer = 0;
    this.state = 'intro';
    this.stateTimer = 1.6;
    this.slamCd = 2.4;
    this.rockCd = 4.2;
    this.chargeCd = 7;
    this.slamTimer = 0;
    this.rage = false;
    this.remove = false;
    this.seed = Math.random() * 6.28;
    this.contactCd = 0;
  }

  box() {
    return {
      x: this.x - this.drawH * 0.3,
      y: this.groundY - this.drawH * 0.94,
      w: this.drawH * 0.6,
      h: this.drawH * 0.94,
    };
  }

  takeDamage(amount, fx, onKill) {
    if (this.dying || this.state === 'intro') return false;
    this.hp -= amount;
    this.hurtFlash = 0.14;
    if (fx) {
      fx.text(this.x, this.groundY - this.drawH * 1.02, `-${Math.round(amount)}`, {
        color: '#ffd9a0', size: 44, life: 0.7,
      });
    }
    if (!this.rage && this.hp / this.maxHp < E.boss.phase2At) {
      this.rage = true;
      this.state = 'roar';
      this.stateTimer = 1.1;
      if (fx) fx.explosion(this.x, this.groundY - this.drawH * 0.5, { scale: 1.1 });
      if (fx) fx.text(this.x, this.groundY - this.drawH * 1.15, 'RAGE!', { color: '#ff7a4a', size: 56, life: 1.1 });
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.dying = true;
      this.deathTimer = 0;
      if (fx) fx.explosion(this.x, this.groundY - this.drawH * 0.5, { scale: 1.6 });
      if (onKill) onKill(this);
      return true;
    }
    return false;
  }

  update(dt, ctx) {
    const { player, fx, spawnProjectile, cameraShake, sfx } = ctx;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.contactCd = Math.max(0, this.contactCd - dt);
    this.stateTimer -= dt;
    this.slamTimer = Math.max(0, this.slamTimer - dt);

    if (this.dying) {
      this.deathTimer += dt;
      if (this.deathTimer > 1.6) this.remove = true;
      if (Math.random() < 0.25 && fx) {
        fx.explosion(this.x + (Math.random() - 0.5) * 260, this.groundY - Math.random() * 300, { scale: 0.8 });
      }
      return;
    }

    this.facingRight = player.x > this.x;
    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    const dirToPlayer = dx > 0 ? 1 : -1;

    switch (this.state) {
      case 'intro':
        if (this.stateTimer <= 0) this.state = 'idle';
        break;

      case 'roar':
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          if (sfx) sfx('roar', { volume: 0.7 });
        }
        break;

      case 'idle': {
        // 缓慢逼近
        // 逼近速度略快于玩家跑速的一半，玩家停不下来但有反应时间
        this.x += dirToPlayer * this.speed * (this.rage ? 1.8 : 1.35) * dt;
        this.slamCd -= dt;
        this.rockCd -= dt;
        this.chargeCd -= dt;
        if (dist < 260 && this.slamCd <= 0) {
          this.state = 'slamWind';
          this.stateTimer = this.rage ? 0.5 : 0.7;
          this.slamTimer = this.stateTimer;
          this.slamCd = E.boss.slamCooldown * (this.rage ? 0.72 : 1);
        } else if (dist > 520 && this.rockCd <= 0) {
          this.state = 'throwWind';
          this.stateTimer = 0.55;
          this.rockCd = E.boss.rockCooldown * (this.rage ? 0.75 : 1);
        } else if (dist > 700 && this.chargeCd <= 0) {
          this.state = 'chargeWind';
          this.stateTimer = 0.6;
          this.chargeCd = 8.5;
        }
        break;
      }

      case 'slamWind':
        if (this.stateTimer <= 0) {
          this.state = 'slam';
          this.stateTimer = 0.34;
          if (cameraShake) cameraShake(18);
          // 地面冲击波：以 BOSS 为圆心向两侧扩散
          for (let i = 0; i < 8; i++) {
            const off = (i % 2 ? 1 : -1) * (60 + i * 70);
            if (fx) {
              fx.dust(this.x + off, this.groundY, { scale: 1.2, count: 1, dir: Math.sign(off) });
            }
          }
          const onGround = player.onGround && Math.abs(player.feetY - this.groundY) < 80;
          if (onGround && dist < 560) {
            player.takeDamage(this.damage, dirToPlayer, fx, sfx);
            ctx.state.breakCombo();
          }
          if (sfx) sfx('roar', { volume: 0.35, rate: 1.34 });
        }
        break;

      case 'slam':
        if (this.stateTimer <= 0) this.state = 'idle';
        break;

      case 'throwWind':
        if (this.stateTimer <= 0) {
          this.state = 'idle';
          const ox = this.x - 40;
          const oy = this.groundY - this.drawH * 0.72;
          const vx = dirToPlayer * 620;
          const targetY = player.feetY - 40;
          const flight = Math.max(0.6, Math.abs((player.x - ox) / vx));
          const vy = (targetY - oy) / flight - 0.5 * 1200 * flight;
          spawnProjectile({
            kind: 'rock', x: ox, y: oy, vx, vy, gravity: 1200,
            damage: this.damage, owner: 'enemy', drawH: 110, life: 4,
          });
          if (sfx) sfx('throw', { volume: 0.6, rate: 0.7 });
        }
        break;

      case 'chargeWind':
        if (this.stateTimer <= 0) {
          this.state = 'charge';
          this.stateTimer = 0.9;
        }
        break;

      case 'charge':
        this.x += dirToPlayer * 640 * dt;
        if (fx && Math.random() < 0.5) fx.dust(this.x, this.groundY, { scale: 1.4, count: 1, dir: -dirToPlayer });
        if (this.stateTimer <= 0) this.state = 'idle';
        break;

      default:
        this.state = 'idle';
    }

    // 接触伤害
    if (this.contactCd <= 0 && dist < 240 && Math.abs(player.feetY - this.groundY) < 320) {
      player.takeDamage(this.damage * 0.8, dirToPlayer, fx, sfx);
      this.contactCd = 1.1;
      ctx.state.breakCombo();
    }
  }
}

/** 按区域权重抽一个敌人类型 */
export function pickEnemyType(zone) {
  const total = zone.spawn.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const e of zone.spawn) {
    r -= e.weight;
    if (r <= 0) return e.type;
  }
  return zone.spawn[0].type;
}

export function createEnemy(type, x, groundY, elapsed) {
  return new Enemy(type, x, groundY, { hpScale: difficultyAt(elapsed) });
}

export default { Enemy, Boss, createEnemy, pickEnemyType };
