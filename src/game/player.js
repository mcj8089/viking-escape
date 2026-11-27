/**
 * 玩家控制
 * ------------------------------------------------------------------
 * 骑野猪的维京人：自动向前跑，玩家控制加速/减速、跳跃、下蹲与投掷。
 * 手感细节：
 *   - 郊狼时间 + 跳跃缓冲，起跳不"吃指令"；
 *   - 下蹲压低碰撞盒，可以钻过飞行物的低位判定；
 *   - 受击有短暂无敌与击退，避免连续掉血；
 *   - 掉落断崖不直接判死，损失生命后回到前方地面（保留跑酷容错）。
 */
import { GAME_CONFIG } from '../../config/game.config.js';

const P = GAME_CONFIG.player;
const WORLD = GAME_CONFIG.world;
const GROUND = GAME_CONFIG.meta.groundY;

export class Player {
  constructor(cfg = GAME_CONFIG) {
    this.cfg = cfg;
    this.reset(0);
  }

  reset(worldX) {
    this.x = worldX;
    this.feetY = GROUND;
    this.vy = 0;
    this.hp = P.maxHp;
    this.maxHp = P.maxHp;
    this.ammo = { axe: P.startAmmo, fire: 4 };
    this.weapon = 'axe';
    this.onGround = true;
    this.duck = false;
    this.sprinting = false;
    this.braking = false;
    this.runPhase = 0;
    this.speedMul = 1;
    this.invuln = 0;
    this.hurtTimer = 0;
    this.shield = 0;
    this.dead = false;
    this.deadTimer = 0;
    this.fireCd = 0;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.landTimer = 0;
    this.fallRecover = 0;
  }

  get screenH() {
    return P.scaleH;
  }

  get hitW() {
    return this.duck ? P.hitW * 1.05 : P.hitW;
  }

  get hitH() {
    return this.duck ? P.hitH * 0.62 : P.hitH;
  }

  get invulnerable() {
    return this.invuln > 0 || this.shield > 0;
  }

  /** 命中判定盒（以脚为基准向上） */
  box() {
    return {
      x: this.x - this.hitW / 2,
      y: this.feetY - this.hitH,
      w: this.hitW,
      h: this.hitH,
    };
  }

  update(dt, input, level, worldSpeed, fx, sfx) {
    if (this.dead) {
      this.deadTimer += dt;
      this.vy += WORLD.gravity * dt;
      this.feetY = Math.min(GROUND, this.feetY + this.vy * dt);
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.shield = Math.max(0, this.shield - dt);
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // ---- 横向速度 ----
    this.sprinting = !!input.right && !this.duck;
    this.braking = !!input.left && !this.duck;
    let mul = 1;
    if (this.sprinting) mul = WORLD.sprintMul;
    else if (this.braking) mul = WORLD.brakeMul;
    this.speedMul = mul;
    this.x += worldSpeed * mul * dt;

    // ---- 下蹲 ----
    this.duck = !!input.duck && this.onGround;

    // ---- 跳跃 ----
    if (input.jumpPressed) this.jumpBuffer = P.jumpBuffer;
    if (this.onGround) this.coyote = P.coyote;
    else this.coyote = Math.max(0, this.coyote - dt);

    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.vy = P.jumpVel;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.duck = false;
      if (fx) fx.dust(this.x, this.feetY, { scale: 0.8, count: 2, dir: -1 });
      if (sfx) sfx('jump', { volume: 0.55 });
    }

    // ---- 重力与落地 ----
    const prevFeet = this.feetY;
    this.vy += WORLD.gravity * dt;
    this.feetY += this.vy * dt;

    if (this.fallRecover > 0) {
      this.fallRecover -= dt;
    }

    if (this.vy >= 0) {
      const ground = level.groundAt(this.x);
      const plat = level.platformBelow(this.x, prevFeet, this.feetY);
      let landed = false;
      if (plat && (!ground || plat.y < ground)) {
        this.feetY = plat.y;
        landed = true;
      } else if (ground !== null && this.feetY >= ground) {
        this.feetY = ground;
        landed = true;
      }
      if (landed) {
        if (!this.onGround && this.vy > 400) {
          if (fx) fx.dust(this.x, this.feetY, { scale: 1.1, count: 2, dir: -1 });
          if (sfx) sfx('land', { volume: 0.4 });
          this.landTimer = 0.12;
        }
        this.vy = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    } else {
      this.onGround = false;
    }

    // ---- 掉进断崖：扣血并回到前方地面 ----
    if (this.feetY > GROUND + 260 && this.fallRecover <= 0) {
      const ahead = level.segments.find((s) => s.x > this.x + 60 && s.x < this.x + 900);
      const target = ahead ? ahead.x + 120 : this.x + 600;
      this.feetY = GROUND - 700;
      this.vy = 0;
      this.x = target;
      this.fallRecover = 1.0;
      this.takeDamage(16, 1, fx, sfx);
      if (sfx) sfx('hurt', { volume: 0.5 });
    }

    // ---- 奔跑动画相位 ----
    if (this.onGround) {
      // 4 帧跑动循环：约 2.6 次/秒（≈10 帧/秒）。之前 8.6 次/秒
      // 等于每秒换 34 次姿势，看起来就是高频抖动
      this.runPhase += dt * (2.05 + this.speedMul * 0.55);
      this.runPhase %= 1;
    } else {
      this.runPhase += dt * 0.9;
      this.runPhase %= 1;
    }
  }

  takeDamage(amount, dir, fx, sfx) {
    if (this.dead) return false;
    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - 0.8);
      if (sfx) sfx('shield', { volume: 0.45 });
      return false;
    }
    if (this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = P.invulnOnHit;
    this.hurtTimer = 0.35;
    this.x -= 26 * (dir || 1);
    if (fx) {
      fx.hitBurst(this.x, this.feetY - this.hitH * 0.55, { scale: 1.2 });
    }
    if (sfx) sfx('hurt', { volume: 0.6 });
    if (this.hp <= 0) {
      this.dead = true;
      this.deadTimer = 0;
      this.vy = -420;
      if (sfx) sfx('death', { volume: 0.7 });
    }
    return true;
  }

  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  addAmmo(n) {
    this.ammo.axe = Math.min(P.maxAmmo, this.ammo.axe + n);
  }

  switchWeapon() {
    this.weapon = this.weapon === 'axe' ? 'fire' : 'axe';
    return this.weapon;
  }

  canFire() {
    return !this.dead && this.fireCd <= 0 && this.ammo[this.weapon] > 0;
  }

  consumeShot() {
    const w = GAME_CONFIG.weapons[this.weapon];
    this.ammo[this.weapon] = Math.max(0, this.ammo[this.weapon] - w.ammoCost);
    this.fireCd = w.cooldown;
  }
}

export default Player;
