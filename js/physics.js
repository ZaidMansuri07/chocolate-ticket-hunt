/* Chocolate ticket hunt 3D: light physics for loose props.
   Bodies are axis-aligned boxes with gravity, bounce, floor friction, stacking,
   static colliders (tables, walls) and "pushers" (the player and workers).
   The collision maths ignores rotation on purpose so it stays cheap; bodies
   only tumble visually while airborne and settle flat when they land.
   Debris can be given a lifetime and is removed when it runs out. */
(function () {
  const GRAVITY = 22;

  class Body {
    constructor(mesh, hx, hy, hz, o = {}) {
      this.mesh = mesh;
      this.p = mesh.position;
      this.v = new THREE.Vector3();
      this.h = new THREE.Vector3(hx, hy, hz);
      this.m = o.mass || 1;
      this.im = 1 / this.m;
      this.e = o.bounce ?? 0.25;
      this.spin = new THREE.Vector3();
      this.life = o.life || 0;   // seconds; 0 = stays forever
      this.age = 0;
      this.rest = 0;             // frames spent at rest (sleeping after a while)
      this.ground = false;
      this.onRemove = o.onRemove;
      this.tag = o.tag || '';
    }
    get asleep() { return this.rest > 40; }
    wake() { this.rest = 0; }
    push(vx, vy, vz, spin = 0) {
      this.v.x += vx; this.v.y += vy; this.v.z += vz;
      if (spin) this.spin.set((Math.random() - .5) * spin, (Math.random() - .5) * spin, (Math.random() - .5) * spin);
      this.wake();
    }
  }

  class World {
    constructor(scene) {
      this.scene = scene;
      this.bodies = [];
      this.statics = [];
      this.max = 46; // hard cap keeps every frame cheap
    }
    addStatic(minx, minz, maxx, maxz, top = 2) {
      const s = { minx, minz, maxx, maxz, top };
      this.statics.push(s);
      return s;
    }
    add(b) {
      this.bodies.push(b);
      this.scene.add(b.mesh);
      while (this.bodies.length > this.max) {
        // drop the oldest temporary piece first, else the oldest body
        const i = this.bodies.findIndex(x => x.life > 0);
        this.remove(this.bodies[i >= 0 ? i : 0]);
      }
      return b;
    }
    remove(b) {
      const i = this.bodies.indexOf(b);
      if (i < 0) return;
      this.bodies.splice(i, 1);
      this.scene.remove(b.mesh);
      // wake anything that might have been resting on it
      for (const o of this.bodies) if (Math.abs(o.p.x - b.p.x) < 2 && Math.abs(o.p.z - b.p.z) < 2) o.wake();
      b.onRemove && b.onRemove(b);
    }
    clear(filter) {
      for (const b of this.bodies.slice()) if (!filter || filter(b)) this.remove(b);
    }

    step(dt, pushers) {
      const n = 2, h = dt / n;
      for (let k = 0; k < n; k++) {
        this._integrate(h);
        this._pushers(pushers, h);
        this._pairs();
      }
      this._settle(dt);
    }

    _integrate(dt) {
      for (const b of this.bodies) {
        if (b.asleep) continue;
        b.ground = false;
        b.v.y -= GRAVITY * dt;
        b.p.addScaledVector(b.v, dt);
        if (b.p.y - b.h.y < 0) {
          b.p.y = b.h.y;
          b.v.y = b.v.y < -2.5 ? -b.v.y * b.e : 0;
          b.ground = true;
        }
        for (const s of this.statics) this._static(b, s);
      }
    }

    _static(b, s) {
      const bot = b.p.y - b.h.y;
      if (bot >= s.top) return;
      const ox1 = b.p.x + b.h.x - s.minx, ox2 = s.maxx - (b.p.x - b.h.x);
      const oz1 = b.p.z + b.h.z - s.minz, oz2 = s.maxz - (b.p.z - b.h.z);
      if (ox1 <= 0 || ox2 <= 0 || oz1 <= 0 || oz2 <= 0) return;
      const oy = s.top - bot;
      const ox = Math.min(ox1, ox2), oz = Math.min(oz1, oz2);
      if (oy < ox && oy < oz && b.v.y <= 0.5) { // land on top
        b.p.y += oy;
        b.v.y = b.v.y < -2.5 ? -b.v.y * b.e : 0;
        b.ground = true;
      } else if (ox < oz) {
        const d = ox1 < ox2 ? -1 : 1;
        b.p.x += d * ox;
        if (b.v.x * d < 0) b.v.x = -b.v.x * b.e;
      } else {
        const d = oz1 < oz2 ? -1 : 1;
        b.p.z += d * oz;
        if (b.v.z * d < 0) b.v.z = -b.v.z * b.e;
      }
    }

    // pushers: {x, z, r, h, vx, vz}: circles that shove bodies out of the way
    _pushers(list, dt) {
      if (!list) return;
      for (const q of list) {
        for (const b of this.bodies) {
          if (b.p.y - b.h.y > q.h) continue;
          const cx = Math.max(b.p.x - b.h.x, Math.min(q.x, b.p.x + b.h.x));
          const cz = Math.max(b.p.z - b.h.z, Math.min(q.z, b.p.z + b.h.z));
          let dx = cx - q.x, dz = cz - q.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= q.r * q.r) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) { dx = b.p.x - q.x; dz = b.p.z - q.z; d = Math.hypot(dx, dz) || 1; }
          const nx = dx / d, nz = dz / d, pen = q.r - Math.min(d, q.r);
          b.p.x += nx * pen; b.p.z += nz * pen;
          const along = q.vx * nx + q.vz * nz;
          const vn = b.v.x * nx + b.v.z * nz;
          const want = Math.max(along, 0) * 1.15 + 0.6;
          if (vn < want) {
            b.v.x += nx * (want - vn) * b.im * Math.min(1, b.m);
            b.v.z += nz * (want - vn) * b.im * Math.min(1, b.m);
            if (along > 4 && b.ground) { b.v.y += 1.2 * b.im; b.spin.y += (Math.random() - .5) * 6; }
          }
          b.wake();
        }
      }
    }

    _pairs() {
      const B = this.bodies, n = B.length;
      for (let i = 0; i < n; i++) {
        const a = B[i];
        for (let j = i + 1; j < n; j++) {
          const b = B[j];
          if (a.asleep && b.asleep) continue;
          const dx = b.p.x - a.p.x, ox = a.h.x + b.h.x - Math.abs(dx);
          if (ox <= 0) continue;
          const dy = b.p.y - a.p.y, oy = a.h.y + b.h.y - Math.abs(dy);
          if (oy <= 0) continue;
          const dz = b.p.z - a.p.z, oz = a.h.z + b.h.z - Math.abs(dz);
          if (oz <= 0) continue;
          const tot = a.im + b.im;
          let axis, o, sgn;
          if (oy <= ox && oy <= oz) { axis = 'y'; o = oy; sgn = dy >= 0 ? 1 : -1; }
          else if (ox <= oz) { axis = 'x'; o = ox; sgn = dx >= 0 ? 1 : -1; }
          else { axis = 'z'; o = oz; sgn = dz >= 0 ? 1 : -1; }
          a.p[axis] -= sgn * o * a.im / tot;
          b.p[axis] += sgn * o * b.im / tot;
          const rv = (b.v[axis] - a.v[axis]) * sgn;
          if (rv < 0) {
            const e = axis === 'y' ? 0 : Math.min(a.e, b.e);
            const jn = -(1 + e) * rv / tot;
            a.v[axis] -= sgn * jn * a.im;
            b.v[axis] += sgn * jn * b.im;
          }
          if (axis === 'y') {
            const top = sgn > 0 ? b : a, low = sgn > 0 ? a : b;
            top.ground = true;
            if (top.v.y < low.v.y) top.v.y = low.v.y;
            // whatever sits on top drifts with what it sits on
            top.v.x += (low.v.x - top.v.x) * 0.2;
            top.v.z += (low.v.z - top.v.z) * 0.2;
          }
          if (a.asleep !== b.asleep) { a.wake(); b.wake(); }
        }
      }
    }

    _settle(dt) {
      const HALF = Math.PI / 2;
      for (const b of this.bodies.slice()) {
        if (b.ground) {
          const f = Math.max(0, 1 - 7 * dt);
          b.v.x *= f; b.v.z *= f;
          b.spin.multiplyScalar(Math.max(0, 1 - 8 * dt));
          // ease the tumble back to lying flat
          const r = b.mesh.rotation;
          r.x += (Math.round(r.x / HALF) * HALF - r.x) * Math.min(1, 10 * dt);
          r.z += (Math.round(r.z / HALF) * HALF - r.z) * Math.min(1, 10 * dt);
          r.y += b.spin.y * dt;
          if (b.v.lengthSq() < 0.03 && Math.abs(b.spin.y) < 0.05) b.rest++;
          else b.rest = 0;
        } else if (!b.asleep) {
          b.mesh.rotation.x += b.spin.x * dt;
          b.mesh.rotation.y += b.spin.y * dt;
          b.mesh.rotation.z += b.spin.z * dt;
        }
        if (b.life) {
          b.age += dt;
          const left = b.life - b.age;
          if (left < 0.5) b.mesh.scale.setScalar(Math.max(0.01, left / 0.5));
          if (left <= 0) this.remove(b);
        }
      }
    }
  }

  window.CTHPhysics = { Body, World };
})();
