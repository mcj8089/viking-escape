/**
 * 游戏引擎
 * ------------------------------------------------------------------
 * 职责：主循环、输入、相机、刷怪、碰撞、结算。
 * 渲染只调用 art/ 下的模块，逻辑不直接画东西。
 *
 * 帧率策略：
 *   - 固定步长 1/60 物理更新，最多补 3 帧，避免掉帧后"追帧爆炸"；
 *   - 渲染按真实时间插值，视觉上仍然平滑。
 */
import { GAME_CONFIG } from '../../config/game.config.js';
import { ZONES, zoneAt, difficultyAt, clearBonus } from '../../config/levels.js';
import { RunState } from './state.js';
import { Player } from './player.js';
import { Level } from './level.js';
import { Enemy, Boss, createEnemy, pickEnemyType } from './enemies.js';
import { Effects } from '../art/effects.js';
import Background from '../art/background.js';
import CharacterArt from '../art/characters.js';
import WorldArt from '../art/world.js';

const W = GAME_CONFIG.meta.width;
const H = GAME_CONFIG.meta.height;
const GROUND = GAME_CONFIG.meta.groundY;
const WORLD = GAME_CONFIG.world;

const STEP = 1 / 60;

export class Game {
  constructor({ canvas, assets, audio, ads, save, ui, guide }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.assets = assets;
    this.audio = audio;
    this.ads = ads;
    this.save = save;
    this.ui = ui;
    this.guide = guide;

    this.quality = this._pickQuality();
    this.bg = new Background(assets, this.quality);
    this.chars = new CharacterArt(assets);
    this.worldArt = new WorldArt(assets);
    this.fx = new Effects(assets, this.quality);

    this.player = new Player();
    this.state = new RunState(GAME_CONFIG);
    this.level = new Level(20261023);

    this.camera = { x: 0, y: 0, shake: 0, shakeT: 0 };
    // 渲染插值用的上一逻辑步快照（未初始化时首帧会画到 NaN）
    this.prevCamX = 0;
    this.prevCamY = 0;
    this.prevPlayerX = this.player.x;
    this.prevPlayerFeet = this.player.feetY;
    this.renderAlpha = 1;
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.zone = ZONES[0];

    this.mode = 'menu';      // menu | playing | paused | dying | result
    this.input = { left: false, right: false, duck: false, jump: false, jumpPressed: false };
    this.time = 0;
    this.spawnTimer = 2.4;
    this.pickupTimer = 1.6;
    this.acc = 0;
    this.last = 0;
    this.running = false;
    this.boss = null;
    this._bossWarned = false;
    this._hinted = { gap: false, enemy: false, collect: false };
    this._raf = 0;
    this._boundLoop = this._loop.bind(this);
  }

  _pickQuality() {
    const q = GAME_CONFIG.quality;
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
      || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (!isMobile) return q.desktop;
    const mem = navigator.deviceMemory || 4;
    return mem <= 3 ? q.low : q.mobile;
  }

  // ------------------------------------------------------------ 生命周期
  init() {
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.drawMenuScene(0);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.dpr);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.scale = Math.min(w / W, h / H);
    this.offsetX = (w - W * this.scale) / 2;
    this.offsetY = (h - H * this.scale) / 2;

    // 把"游戏画面在屏幕上的实际矩形"写进 CSS 变量：
    // 竖屏时上下会有黑边，HUD / 触控按钮要贴在这个矩形里，而不是贴着屏幕边。
    const rs = document.documentElement.style;
    rs.setProperty('--game-x', (this.offsetX / dpr).toFixed(1) + 'px');
    rs.setProperty('--game-y', (this.offsetY / dpr).toFixed(1) + 'px');
    rs.setProperty('--game-w', (W * this.scale / dpr).toFixed(1) + 'px');
    rs.setProperty('--game-h', (H * this.scale / dpr).toFixed(1) + 'px');
  }

  startRun({ revive = false } = {}) {
    this.level = new Level(20261023);
    this.player.reset(320);
    this.state.reset();
    this.enemies.length = 0;
    this.projectiles.length = 0;
    this.pickups.length = 0;
    this.fx.items.length = 0;
    this.fx.texts.length = 0;
    this.camera.x = 0;
    this.camera.shake = 0;
    // 与插值快照同步，避免开局第一帧从上一局的相机位置拉出一条残影
    this.prevCamX = 0;
    this.prevCamY = 0;
    this.prevPlayerX = this.player.x;
    this.prevPlayerFeet = this.player.feetY;
    this.spawnTimer = 2.2;
    this.pickupTimer = 1.2;
    this.boss = null;
    this._bossWarned = false;
    this._hinted = { gap: false, enemy: false, collect: false };
    this.zone = ZONES[0];
    this.mode = 'playing';
    this.ads.startRun();
    // 先切界面：把结算 / 暂停 / 菜单这些遮罩收起来，再开一局（否则重开会叠着旧结算）
    this.ui.screen('run');
    this.ui.setHudVisible(true);
    this.ui.bossBar(false, 0);
    this.ui.setZoneName(this.zone.name);
    this.audio.playMusic('run');
    if (!revive) this.audio.play('ui', { volume: 0.4 });

    const sdk = window.GameSDK;
    if (sdk && sdk.trackStart) sdk.trackStart({ mode: 'escape' });

    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      this._raf = requestAnimationFrame(this._boundLoop);
    }
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.audio.suspend();
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.last = performance.now();
    this.audio.resume();
  }

  quitToMenu() {
    this.mode = 'menu';
    this.ui.setHudVisible(false);
    this.ui.bossBar(false, 0);
    this.audio.playMusic('menu');
    this.ui.screen('menu');
  }

  /** 复活：满血继续，保留分数 */
  revive() {
    this.player.dead = false;
    this.player.deadTimer = 0;
    this.player.hp = this.player.maxHp;
    this.player.invuln = 2.2;
    this.player.vy = 0;
    this.player.feetY = GROUND;
    this.state.revives += 1;
    this.enemies.length = 0;
    this.projectiles = this.projectiles.filter((p) => p.owner !== 'enemy');
    this.mode = 'playing';
    this.ui.setHudVisible(true);
    this.audio.playMusic(this.boss && !this.boss.dying ? 'boss' : 'run');
    const sdk = window.GameSDK;
    if (sdk && sdk.trackRevive) sdk.trackRevive({ ok: true });
  }

  // ------------------------------------------------------------ 输入
  setInput(key, value) {
    if (key === 'jump') {
      if (value && !this.input.jump) this.input.jumpPressed = true;
      this.input.jump = value;
    } else {
      this.input[key] = value;
    }
  }

  pressJump() {
    this.input.jumpPressed = true;
  }

  // ------------------------------------------------------------ 主循环
  _loop(now) {
    if (!this.running) return;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.25) dt = 0.25;      // 切后台回来不要瞬移
    this.acc += dt;

    let steps = 0;
    while (this.acc >= STEP && steps < 3) {
      this._update(STEP);
      this.acc -= STEP;
      steps++;
    }
    if (steps === 0) this.acc = Math.min(this.acc, STEP);

    // 插值系数一律取 acc/STEP：即使这一帧没推进物理步（高刷屏常见），
    // prev→cur 也正好跨一个 STEP，用同一个系数才能保持位移连续；
    // 之前 steps===0 时强制取 0，会在「不推进的帧」上倒退一格再跳回来
    this.renderAlpha = Math.min(1, this.acc / STEP);
    this._lastSteps = steps;   // 调试/回归用：这一帧推进了几个物理步
    this._render();
    this._raf = requestAnimationFrame(this._boundLoop);
  }

  _update(dt) {
    this.time += dt;
    // 渲染插值：固定步长下每帧推进的步数会 1/2 抖动，直接画最新状态
    // 会让背景以 8.7px 的台阶跳，看起来就是整屏发颤
    this.prevCamX = this.camera.x;
    this.prevCamY = this.camera.y;
    this.prevPlayerX = this.player ? this.player.x : 0;
    this.prevPlayerFeet = this.player ? this.player.feetY : 0;
    this.bg.update(dt, this.camera);

    if (this.mode === 'menu') {
      // 菜单背景会一直缓慢推进，地形也要跟着补，否则跑出第一段地面后
      // 画面底部会突然没有地面（右侧空一块）
      this.camera.x += 24 * dt;
      this.level.extend(this.camera.x, 0, ZONES[0]);
      this.fx.update(dt);
      return;
    }

    if (this.mode === 'result' || this.mode === 'dying') {
      this.fx.update(dt);
      this._updateShake(dt);
      if (this.mode === 'dying') {
        // 死亡演出计时（player.update 在这一帧不再调用，必须在这里推进，
        // 否则 deadTimer 永远停在 0，结算界面永远不弹）
        this.player.deadTimer += dt;
        if (this.player.deadTimer > 1.35) this._finish(false);
      }
      return;
    }

    if (this.mode !== 'playing') return;

    const st = this.state;
    // 区域与速度
    this.zone = zoneAt(st.elapsed);
    // BOSS 战：镜头锁死（竞技场），否则玩家跑得比巨人快，两秒就把 BOSS 甩出画面
    const arenaLock = !!(this.boss && !this.boss.dying);
    const speed = arenaLock
      ? 0
      : Math.min(WORLD.maxSpeed, WORLD.baseSpeed + st.elapsed * WORLD.speedRampPerSec);
    this.worldSpeed = speed;
    st.tick(dt, speed);
    this.level.extend(this.camera.x, st.elapsed, this.zone);

    // 相机
    this.camera.x += speed * dt;
    // 纵向跟随：站上岛链/高台时镜头跟着抬起来，「高度」才有体感
    // 上限 66：抬得再高也不让地面条带的下缘露出屏幕底部
    const targetY = Math.min(66, Math.max(0, (GROUND - this.player.feetY) * 0.34));
    this.camera.y += (targetY - this.camera.y) * Math.min(1, dt * 6.5);
    this._updateShake(dt);

    // 玩家
    this.player.update(dt, this.input, this.level, speed, this.fx, (n, o) => this.audio.play(n, o));
    this.input.jumpPressed = false;

    // 限制玩家在屏幕内的横向范围（加速/减速产生位移）
    const sx = this.player.x - this.camera.x;
    if (sx < 300) this.player.x = this.camera.x + 300;
    if (sx > 820) this.player.x = this.camera.x + 820;

    // 连击倒计时
    if (st.combo > 0) {
      // 由 st.tick 处理
    }

    this._updateSpawns(dt);
    this._updateEnemies(dt);
    this._updateProjectiles(dt);
    this._updatePickups(dt);
    this._checkBoss();
    this._updateZoneMusic();

    this.fx.update(dt);
    this._updateHud();
    this._updateHints();
    // 提示是以世界坐标记录的，每帧要跟着镜头同步到屏幕（之前漏了这一步，
    // 提示框会永远不显示）
    if (this.guide) this.guide.update(dt, this.camera);

    // 引导事件
    if (this.player.onGround && Math.abs(this.player.vy) < 1) this.guide.notify('ground');

    // 结束判定
    if (this.player.dead && this.mode === 'playing') {
      this.mode = 'dying';
      this.audio.stopMusic(0.8);
      this.ui.bossBar(false, 0);
    }
    if (this.state.timeLeft <= 0 && this.mode === 'playing') {
      this._finish(true);
    }
  }

  _updateShake(dt) {
    if (this.camera.shake > 0) {
      this.camera.shake = Math.max(0, this.camera.shake - dt * GAME_CONFIG.camera.shakeDecay * 12);
    }
  }

  shake(amount) {
    this.camera.shake = Math.min(GAME_CONFIG.camera.maxShake, this.camera.shake + amount);
  }

  // ------------------------------------------------------------ 刷怪
  _updateSpawns(dt) {
    const st = this.state;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const diff = difficultyAt(st.elapsed);
      // 密度随局内时间继续爬升（前 40 秒较松，越往后压力越大）
      const ramp = 1 + Math.min(1.15, st.elapsed / 140);
      const interval = Math.max(0.62, 3.2 / (this.zone.enemyRate * diff * ramp));
      this.spawnTimer = interval * (0.8 + Math.random() * 0.45);

      // 同屏上限：避免整群叠在玩家身上连打（原作也是一两个一组上）
      const alive = this.enemies.filter((e) => !e.dying).length;
      const cap = Math.min(7, (this.zone.maxAlive || 4) + Math.floor(st.elapsed / 75));
      if (alive < cap) {
        const x = this.camera.x + W + 120 + Math.random() * 260;
        const type = pickEnemyType(this.zone);
        const y = this.level.spawnY(x);
        if (y === null) {
          // 正下方是峡谷深处，没有落脚点：这一只不刷，等下一刻
          this.spawnTimer = 0.45;
        } else {
          const e = createEnemy(type, x, y, st.elapsed);
          if (type === 'bomber') {
            // 飞行兵：抬到空中
            e.groundY = GROUND - (260 + Math.random() * 160);
          }
          // 站在浮空岛上的敌人只能在本岛范围内活动，否则会走出岛边吊在半空
          const host = this.level.platforms.find((q) => x > q.x + 24 && x < q.x + q.w - 24);
          if (host && Math.abs(host.y - y) < 2) e.keepOn = [host.x + 18, host.x + host.w - 18];
          if (!e.elite && type !== 'bomber' && st.elapsed > 42 && Math.random() < Math.min(0.3, st.elapsed / 600)) {
            // 精英：血量与体型都更大，身上带一圈金色气场
            e.elite = true;
            e.maxHp = Math.round(e.maxHp * 1.8);
            e.hp = e.maxHp;
            e.drawH *= 1.16;
            e.speed *= 1.1;
          }
          this.enemies.push(e);
          if (this.guide) this.guide.notify('enemySeen');
        }
      } else {
        // 满员时把计时器压短一点，等空位出现马上补上
        this.spawnTimer = 0.6;
      }
    }

    // 关卡预设的战利品（岛链脊线、踏脚岛上），进入预备区就实体化
    const lootLim = this.camera.x + W + 760;
    while (this.level.lootSpots.length) {
      const spot = this.level.lootSpots[0];
      if (spot.x > lootLim) break;
      this.level.lootSpots.shift();
      if (spot.x < this.camera.x - 400) continue;
      this.pickups.push(this._makePickup(spot.kind, spot.x, spot.y, spot.kind === 'gem' ? 76 : 56));
    }

    // 地面/空中的战利品
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.pickupTimer = (1.5 + Math.random() * 1.6) / this.zone.pickupRate;
      this._spawnPickupCluster();
    }
  }

  _spawnPickupCluster() {
    const st = this.state;
    const baseX = this.camera.x + W + 200 + Math.random() * 420;
    const r = Math.random();
    if (r < 0.16) {
      // 宝石
      this.pickups.push(this._makePickup('gem', baseX, GROUND - 150, 76));
      return;
    }
    if (r < 0.23) {
      this.pickups.push(this._makePickup('heart', baseX, GROUND - 150, 76));
      return;
    }
    if (r < 0.29) {
      this.pickups.push(this._makePickup('shield', baseX, GROUND - 160, 86));
      return;
    }
    if (r < 0.4) {
      this.pickups.push(this._makePickup('ammo', baseX, GROUND - 140, 64));
      return;
    }
    // 金币串：地面上一段弧形
    const n = 4 + Math.floor(Math.random() * 4);
    const plat = this.level.platforms.find((p) => baseX > p.x && baseX < p.x + p.w);
    const baseY = plat ? plat.y - 60 : GROUND - 100;
    for (let i = 0; i < n; i++) {
      const x = baseX + i * 96;
      const y = baseY - Math.sin((i / (n - 1)) * Math.PI) * 70;
      this.pickups.push(this._makePickup('coin', x, y, 56));
    }
    if (Math.random() < 0.2) st.combo = st.combo; // 占位，保持随机序列稳定
  }

  _makePickup(kind, x, y, drawH) {
    return { kind, x, y, drawH, seed: Math.random() * 6.28, collected: false };
  }

  // ------------------------------------------------------------ 实体更新
  _updateEnemies(dt) {
    const ctx = {
      player: this.player,
      state: this.state,
      fx: this.fx,
      cameraShake: (n) => this.shake(n),
      spawnProjectile: (p) => this._spawnProjectile(p),
      sfx: (n, o) => this.audio.play(n, o),
    };
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, ctx);
      // 岛上的敌人不许走出岛沿（否则会站在半空里）
      if (e.keepOn) e.x = Math.max(e.keepOn[0], Math.min(e.keepOn[1], e.x));
      if (e.x < this.camera.x - 700) e.remove = true;
      if (e.remove) {
        this.enemies.splice(i, 1);
        continue;
      }
      // 接触伤害（近战单位撞到玩家）
      if (!e.dying && e.type !== 'archer' && e.contactCd <= 0) {
        const b = e.box();
        const pb = this.player.box();
        if (this._overlap(b, pb)) {
          this.player.takeDamage(e.damage, Math.sign(this.player.x - e.x) || 1, this.fx, (n, o) => this.audio.play(n, o));
          e.contactCd = 0.9;
          this.state.breakCombo();
        }
      }
    }

    if (this.boss) {
      this.boss.update(dt, ctx);
      if (this.boss.remove) this.boss = null;
      else {
        this.ui.bossBar(true, this.boss.hp / this.boss.maxHp, 'hud.boss', this.boss.rage);
      }
    }
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'axe') p.rot += dt * 22;
      if (p.kind === 'rock') p.rot += dt * 5;
      if (p.kind === 'fire') p.rot = Math.sin(p.life * 12) * 0.15;
      p.seed = (p.seed || 0) + dt;

      // 出界 / 超时
      if (p.life <= 0 || p.x < this.camera.x - 300 || p.x > this.camera.x + W + 500) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // 炸弹引信
      if (p.kind === 'firepot') {
        p.fuse -= dt;
        const ground = this.level.groundAt(p.x);
        const hitGround = ground !== null && p.y > ground - 20;
        if (p.fuse <= 0 || hitGround) {
          this._explode(p);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (p.owner === 'player') {
        let hitSomething = false;
        const pb = { x: p.x - 26, y: p.y - 26, w: 52, h: 52 };
        for (const e of this.enemies) {
          if (e.dying) continue;
          if (this._overlap(pb, e.box())) {
            const killed = e.takeDamage(p.damage, this.fx, (en) => this._onKill(en));
            this.fx.hitBurst(p.x, p.y, { scale: 0.9, fire: p.kind === 'fire' });
            this.audio.play('hit', { volume: 0.5 });
            this.shake(3);
            if (p.splash) this._splash(p);
            hitSomething = true;
            if (!killed && p.pierce > 0) {
              p.pierce -= 1;
            } else {
              break;
            }
          }
        }
        if (this.boss && !this.boss.dying && !hitSomething) {
          if (this._overlap(pb, this.boss.box())) {
            this.boss.takeDamage(p.damage, this.fx, (b) => this._onBossKill(b));
            this.fx.hitBurst(p.x, p.y, { scale: 1, fire: p.kind === 'fire' });
            this.audio.play('hit', { volume: 0.55, rate: 0.9 });
            this.shake(5);
            if (p.splash) this._splash(p);
            hitSomething = true;
          }
        }
        if (hitSomething) {
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        // 敌方投射物打到玩家
        const pb = this.player.box();
        const box = { x: p.x - 26, y: p.y - 26, w: 52, h: 52 };
        if (this._overlap(box, pb)) {
          if (p.kind === 'firepot') this._explode(p);
          this.player.takeDamage(p.damage, p.vx > 0 ? -1 : 1, this.fx, (n, o) => this.audio.play(n, o));
          this.state.breakCombo();
          this.projectiles.splice(i, 1);
          continue;
        }
        // 落地消失
        const g = this.level.groundAt(p.x);
        if (g !== null && p.y > g) {
          if (p.kind === 'firepot') this._explode(p);
          else this.fx.dust(p.x, g, { scale: 0.7, count: 1 });
          this.projectiles.splice(i, 1);
          continue;
        }
      }
    }
  }

  _splash(p) {
    const radius = p.splash;
    for (const e of this.enemies) {
      if (e.dying) continue;
      const d = Math.hypot(e.x - p.x, e.groundY - p.y);
      if (d < radius) {
        e.takeDamage(p.damage * 0.55, this.fx, (en) => this._onKill(en));
      }
    }
    if (this.boss && !this.boss.dying) {
      const d = Math.hypot(this.boss.x - p.x, this.boss.groundY - p.y);
      if (d < radius * 1.4) this.boss.takeDamage(p.damage * 0.5, this.fx, (b) => this._onBossKill(b));
    }
    this.fx.explosion(p.x, p.y, { scale: 0.55 });
  }

  _explode(p) {
    this.fx.explosion(p.x, p.y, { scale: 1.0 });
    this.audio.play('hit', { volume: 0.55, rate: 0.7 });
    this.shake(8);
    const pb = this.player.box();
    if (this._overlap({ x: p.x - 90, y: p.y - 90, w: 180, h: 180 }, pb)) {
      this.player.takeDamage(p.damage, 1, this.fx, (n, o) => this.audio.play(n, o));
      this.state.breakCombo();
    }
    for (const e of this.enemies) {
      if (!e.dying && Math.hypot(e.x - p.x, e.groundY - p.y) < 170) {
        e.takeDamage(p.damage * 0.6, this.fx, (en) => this._onKill(en));
      }
    }
  }

  _spawnProjectile(p) {
    p.life = p.life || 2.2;
    p.rot = 0;
    p.seed = 0;
    p.gravity = p.gravity || 0;
    this.projectiles.push(p);
  }

  fire() {
    if (this.mode !== 'playing') return;
    const p = this.player;
    if (!p.canFire()) {
      if (p.ammo[p.weapon] <= 0) {
        this.ui.toast(this.weaponEmptyText());
      }
      return;
    }
    const w = GAME_CONFIG.weapons[p.weapon];
    p.consumeShot();
    const x = p.x + 70;
    const y = p.feetY - (p.duck ? 90 : 170);
    this._spawnProjectile({
      kind: p.weapon === 'axe' ? 'axe' : 'fire',
      x, y,
      vx: w.speed,
      vy: p.weapon === 'axe' ? -40 : -10,
      gravity: w.gravity,
      damage: w.damage,
      owner: 'player',
      drawH: p.weapon === 'axe' ? 74 : 62,
      life: w.life,
      pierce: w.pierce,
      splash: w.splash,
    });
    this.audio.play(w.sfx, { volume: 0.5 });
    this.guide.notify('attack');
    this.ui.pulseWeapon();
  }

  switchWeapon() {
    if (this.mode !== 'playing') return;
    const next = this.player.switchWeapon();
    this.audio.play('ui', { volume: 0.35 });
    this.ui.setWeapon(next, this.player.ammo[next]);
  }

  weaponEmptyText() {
    return this.player.weapon === 'axe' ? 'NO AMMO — GRAB AXES' : 'NO FLASKS — SWAP WEAPON';
  }

  _onKill(e) {
    const gained = this.state.addKill(e.scoreValue);
    this.fx.text(e.x, e.groundY - e.drawH * 1.05, `+${gained}`, { color: '#ffe98a', size: 44 });
    this.fx.explosion(e.x, e.groundY - e.drawH * 0.5, { scale: 0.5 });
    this.audio.play('hit', { volume: 0.45, rate: 0.8 });
    this._dropLoot(e);
    const sdk = window.GameSDK;
    if (sdk && sdk.trackCustom) sdk.trackCustom('kill', { type: e.type, combo: this.state.combo });
  }

  _onBossKill(b) {
    this.state.addKill(b.scoreValue);
    this.state.bossDefeated = true;
    this.fx.text(b.x, b.groundY - 560, '+800', { color: '#ffd166', size: 72, life: 1.4 });
    this.fx.explosion(b.x, b.groundY - 260, { scale: 1.8 });
    this.shake(20);
    this.audio.play('win', { volume: 0.55 });
    this.ui.bossBar(false, 0);
    this.ui.banner('boss.defeated');
    this.audio.playMusic('run');
    for (let i = 0; i < 8; i++) {
      this.pickups.push(this._makePickup('coin', b.x + (i - 4) * 70, GROUND - 220, 56));
    }
    this.pickups.push(this._makePickup('heart', b.x, GROUND - 300, 76));
    const sdk = window.GameSDK;
    if (sdk && sdk.trackCustom) sdk.trackCustom('boss_kill', { time: this.state.elapsed });
  }

  _dropLoot(e) {
    if (Math.random() > e.dropChance) return;
    const r = Math.random();
    if (r < 0.55) {
      for (let i = 0; i < 2; i++) {
        this.pickups.push(this._makePickup('coin', e.x + (i - 0.5) * 54, e.groundY - 120, 56));
      }
    } else if (r < 0.75) {
      this.pickups.push(this._makePickup('gem', e.x, e.groundY - 120, 76));
    } else if (r < 0.88) {
      this.pickups.push(this._makePickup('ammo', e.x, e.groundY - 110, 64));
    } else {
      this.pickups.push(this._makePickup('heart', e.x, e.groundY - 120, 76));
    }
  }

  _updatePickups(dt) {
    const pb = this.player.box();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const it = this.pickups[i];
      if (it.x < this.camera.x - 400) {
        this.pickups.splice(i, 1);
        continue;
      }
      const box = { x: it.x - 34, y: it.y - 68, w: 68, h: 68 };
      if (this._overlap(box, pb)) {
        this._collect(it);
        this.pickups.splice(i, 1);
      }
    }
  }

  _collect(it) {
    const st = this.state;
    switch (it.kind) {
      case 'coin':
        st.addCoin(1);
        this.fx.text(it.x, it.y - 20, '+10', { color: '#ffd76a', size: 32, life: 0.6 });
        this.audio.play('coin', { volume: 0.42 });
        break;
      case 'gem':
        st.addGem(80);
        this.fx.text(it.x, it.y - 20, '+80', { color: '#ff9ec4', size: 40, life: 0.8 });
        this.audio.play('gem', { volume: 0.5 });
        break;
      case 'heart':
        this.player.heal(GAME_CONFIG.pickups.heart.heal);
        this.fx.text(it.x, it.y - 20, `+${GAME_CONFIG.pickups.heart.heal} HP`, { color: '#8affa8', size: 34 });
        this.audio.play('pickup', { volume: 0.5 });
        break;
      case 'shield':
        this.player.shield = GAME_CONFIG.pickups.shield.duration;
        this.fx.text(it.x, it.y - 20, 'SHIELD', { color: '#8ad8ff', size: 36 });
        this.audio.play('shield', { volume: 0.55 });
        break;
      case 'ammo':
        this.player.addAmmo(GAME_CONFIG.pickups.ammo.amount);
        this.fx.text(it.x, it.y - 20, `+${GAME_CONFIG.pickups.ammo.amount}`, { color: '#ffd0a0', size: 32 });
        this.audio.play('pickup', { volume: 0.45 });
        break;
      default:
        break;
    }
    this.fx.pickup(it.x, it.y);
    this.guide.notify('collect');
  }

  _checkBoss() {
    if (this._bossWarned) return;
    if (this.state.elapsed < WORLD.bossAt) return;
    this._bossWarned = true;
    this.state.bossSpawned = true;
    this.ui.banner('boss.incoming', 2.4);
    this.audio.play('roar', { volume: 0.75 });
    this.audio.playMusic('boss');
    this.shake(14);
    const bx = this.camera.x + W + 180;
    // 竞技场必须是实地：万一 bx 落在峡谷上，先把镜头前方补成地面
    this.level.ensureGround(this.camera.x, W + 900);
    this.boss = new Boss(bx, GROUND, { hpScale: 1 });
    this.ui.bossBar(true, 1, 'hud.boss');
  }

  _updateZoneMusic() {
    if (this.boss && !this.boss.dying) return;
    const want = this.zone.music === 'boss' ? 'run' : this.zone.music;
    this.audio.playMusic(want);
  }

  _updateHud() {
    const p = this.player;
    this.ui.updateHud({
      hp: p.hp,
      maxHp: p.maxHp,
      ammo: p.ammo[p.weapon],
      weapon: p.weapon,
      coins: this.state.coins,
      score: this.state.score,
      time: this.state.timeLeft,
      distance: this.state.distance,
      combo: this.state.combo,
      mult: this.state.multiplier,
      shield: p.shield,
    });
  }

  _updateHints() {
    if (this.guide) {
      // 前方断崖提示
      if (!this._hinted.gap) {
        const ahead = this.level.groundAt(this.player.x + 420) === null;
        if (ahead && this.player.onGround) {
          this._hinted.gap = true;
          this.guide.hint('hint.gap', this.player.x + 260, GROUND - 220);
        }
      }
      if (!this._hinted.enemy && this.enemies.length) {
        this._hinted.enemy = true;
        const e = this.enemies[0];
        this.guide.hint('hint.enemy', e.x, e.groundY - 240);
      }
      if (!this._hinted.collect && this.pickups.length) {
        this._hinted.collect = true;
        const it = this.pickups[0];
        this.guide.hint('hint.collect', it.x, it.y - 60);
      }
    }
  }

  _finish(win) {
    if (this.mode === 'result') return;
    this.mode = 'result';
    this.state.win = win;
    this.audio.stopMusic(0.6);
    const bonus = win ? clearBonus(this.player.hp, this.player.maxHp, this.state.coins) : 0;
    const total = this.state.score + bonus;
    this.state.score = total;
    const prevBest = this.save.get('best') || 0;
    this.save.commitRun({
      score: total,
      distance: this.state.distance,
      coins: this.state.coins,
      kills: this.state.kills,
      win,
    });
    const isBest = total > prevBest;
    this.ui.setHudVisible(false);
    this.ui.bossBar(false, 0);
    this.ui.screen('result', {
      win,
      score: this.state.score,
      bonus,
      coins: this.state.coins,
      kills: this.state.kills,
      distance: Math.round(this.state.distance),
      best: this.save.get('best'),
      isBest,
      canRevive: !win && this.ads.canShow('revive'),
      snapshot: this.canvas,
    });
    const sdk = window.GameSDK;
    if (sdk) {
      if (win && sdk.trackWin) sdk.trackWin({ score: total, distance: Math.round(this.state.distance) });
      if (!win && sdk.trackFail) sdk.trackFail({ score: total, distance: Math.round(this.state.distance) });
    }
    if (win) this.audio.play('win', { volume: 0.6 });
    else this.audio.play('lose', { volume: 0.55 });
  }

  _overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // ------------------------------------------------------------ 渲染
  _render() {
    const ctx = this.ctx;
    const s = this.scale || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d1410';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(s, 0, 0, s, this.offsetX, this.offsetY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    // 相机抖动
    let ox = 0, oy = 0;
    if (this.camera.shake > 0) {
      ox = (Math.random() - 0.5) * this.camera.shake * 2;
      oy = (Math.random() - 0.5) * this.camera.shake * 2;
    }
    const a = this.renderAlpha === undefined ? 1 : this.renderAlpha;
    const cam = {
      x: this.prevCamX + (this.camera.x - this.prevCamX) * a,
      y: this.prevCamY + (this.camera.y - this.prevCamY) * a,
      shake: this.camera.shake,
      shakeT: this.camera.shakeT,
    };
    ctx.translate(ox, oy - cam.y);

    this.bg.draw(ctx, cam, this.zone);
    this.worldArt.drawGround(ctx, this.level, cam);
    this.worldArt.drawPlatforms(ctx, this.level, cam, this.time);
    this.worldArt.drawDecor(ctx, this.level, cam);

    // —— 世界坐标层：拾取物 / 敌人 / BOSS / 粒子都用世界坐标，
    //    统一减一次相机横向偏移（背景与地面内部自己处理视角）
    ctx.save();
    ctx.translate(-cam.x, 0);

    // 拾取物
    for (const it of this.pickups) {
      this.chars.drawPickup(ctx, it, this.time);
    }

    // 敌人按 y 排序，远的先画
    const sorted = this.enemies.slice().sort((a, b) => a.groundY - b.groundY);
    for (const e of sorted) this.chars.drawEnemy(ctx, e, this.time);
    if (this.boss) this.chars.drawBoss(ctx, this.boss, this.time);

    this.fx.draw(ctx);
    ctx.restore();

    // 玩家（同样按插值后的坐标画，才能和世界层保持同一节奏）
    const px = (this.prevPlayerX + (this.player.x - this.prevPlayerX) * a) - cam.x;
    const feet = this.prevPlayerFeet + (this.player.feetY - this.prevPlayerFeet) * a;
    const screenPlayer = Object.assign(Object.create(this.player), this.player, { x: px, feetY: feet });
    this.chars.drawHero(ctx, screenPlayer, this.time);

    // 弹道
    for (const p of this.projectiles) {
      const sp = Object.assign({}, p, { x: p.x - cam.x });
      this.chars.drawProjectile(ctx, sp, this.time);
    }

    this.bg.drawAtmosphere(ctx, cam, this.zone);
    this.fx.drawFlash(ctx);

    // 低血量红边
    const hpRatio = this.player.hp / this.player.maxHp;
    if (hpRatio < 0.32 && !this.player.dead && this.mode === 'playing') {
      const pulse = 0.16 + 0.1 * Math.sin(this.time * 6);
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
      g.addColorStop(0, 'rgba(180, 30, 20, 0)');
      g.addColorStop(1, `rgba(180, 30, 20, ${pulse})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 暗角
    const vig = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.42, W / 2, H * 0.52, H * 0.95);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(12, 10, 6, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
    this._drawWorldHint(ctx);
  }

  /** 断崖方向箭头：贴在世界坐标上（呼吸动画由 UI 提示承担） */
  _drawWorldHint(ctx) {
    // 断崖提示在 UI 层做，这里只画一个很淡的地面高亮，帮助识别落点
    if (this.mode !== 'playing') return;
    const aheadX = this.player.x + 240;
    if (this.level.groundAt(aheadX) === null) {
      ctx.save();
      ctx.globalAlpha = 0.18 + 0.08 * Math.sin(this.time * 5);
      const x = aheadX - this.camera.x;
      const g = ctx.createLinearGradient(x - 120, 0, x + 120, 0);
      g.addColorStop(0, 'rgba(255, 230, 150, 0)');
      g.addColorStop(0.5, 'rgba(255, 230, 150, 0.8)');
      g.addColorStop(1, 'rgba(255, 230, 150, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 120, GROUND - 8, 240, 10);
      ctx.restore();
    }
  }

  /** 菜单背景：静止场景 + 轻微推进，避免出现纯色页 */
  drawMenuScene(dt) {
    const ctx = this.ctx;
    const s = this.scale || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d1410';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(s, 0, 0, s, this.offsetX, this.offsetY);
    ctx.save();
    ctx.translate(0, -(this.camera.y || 0));
    this.bg.draw(ctx, this.camera, ZONES[0]);
    // 菜单是静止背景：地面必须铺满整屏。
    // 关卡第一段只到世界 x≈1600，机位在 0 时右边会缺一块地面，
    // 背景的前景灌木就整块露出来，看着像右下角贴了一张深绿色纸。
    const segY = this.level.segments.length ? this.level.segments[0].y : GROUND;
    const menuLevel = {
      segments: [{ x: this.camera.x - 60, w: W + 120, y: segY }],
      platforms: [],
      decor: [],
    };
    this.worldArt.drawGround(ctx, menuLevel, this.camera);
    this.worldArt.drawPlatforms(ctx, this.level, this.camera, this.time);
    this.worldArt.drawDecor(ctx, this.level, this.camera);
    ctx.restore();
  }
}

export default Game;
