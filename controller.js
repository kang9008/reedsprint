// ReedSprint | Original battle.training Armor controller, season 3.
// No network, libraries, credentials, or time-dependent decisions.
globalThis.controller = (() => {
  const F = 65536, TAU = 2 * Math.PI;
  const arc = (x, y) => Math.round(Math.atan2(y, x) * 4096 / TAU);
  const diff = (a, b) => ((a - b + 6144) & 4095) - 2048;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y) / F;
  let W, H, pass, dirs, spec, goals, routes, role, oppBase, priority, flank;
  const index = (x,y) => (x>>16) + W * (y>>16);

  // Four-neighbour distance fields. The border is closed to avoid row wrapping.
  function field(goal) {
    const q = new Int32Array(W*H), d = new Uint16Array(W*H);
    d.fill(65535);
    let a=0, b=0, src=index(goal.x,goal.y), best=Infinity;
    if (!pass[src]) {
      for (let k=0;k<pass.length;k++) if (pass[k]) {
        const t = (k%W+.5-goal.x/F)**2 + ((k/W|0)+.5-goal.y/F)**2;
        if (t<best) { src=k; best=t; }
      }
    }
    d[src]=0; q[b++]=src;
    while (a<b) {
      const v=q[a++], nd=d[v]+1;
      for (let j=0;j<4;j++) {
        const w=v+dirs[j];
        if (pass[w] && d[w]===65535) { d[w]=nd; q[b++]=w; }
      }
    }
    return d;
  }

  // Grid traversal rejects shortcuts through corners of buildings. Pick a
  // farther tile only when the entire segment is open.
  function clear(x,y,mx,my) {
    let c=Math.floor(x), r=Math.floor(y);
    const tx=Math.floor(mx), ty=Math.floor(my);
    const sx=mx>x?1:-1, sy=my>y?1:-1;
    const dx=1/Math.abs(mx-x || 1e-12), dy=1/Math.abs(my-y || 1e-12);
    let a=(sx>0?c+1-x:x-c)*dx, b=(sy>0?r+1-y:y-r)*dy;
    while (c!==tx || r!==ty) {
      if (c!==tx && (r===ty || a<b)) { c+=sx; a+=dx; }
      else { r+=sy; b+=dy; }
      if (c<0 || c>=W || r<0 || r>=H || !pass[c+r*W]) return false;
    }
    return true;
  }

  function waypoint(u,mem) {
    const d=routes[mem.goal], g=goals[mem.goal];
    const x=u.x/F, y=u.y/F;
    let k=index(u.x,u.y), px=x, py=y;
    for (let n=0;n<9 && d[k]>0;n++) {
      let next=k, cost=Infinity;
      for (let j=0;j<4;j++) {
        const v=k+dirs[j];
        if (d[v]>=d[k] || !pass[v]) continue;
        const bx=v%W+.5, by=(v/W|0)+.5;
        const t=(bx-g.x/F)**2+(by-g.y/F)**2+mem.bias*(by-y);
        if (t<cost) {cost=t; next=v;}
      }
      if (next===k) break;
      const nx=next%W+.5, ny=(next/W|0)+.5;
      if (!clear(x,y,nx,ny)) break;
      px=nx; py=ny; k=next;
    }
    mem.px=px;mem.py=py;
  }

  function hello(h) {
    W=h.map.width; H=h.map.height; dirs=[1,-1,W,-W];
    spec=h.rules.units; goals=h.objectives;
    pass=new Uint8Array(W*H);
    for (let y=1;y<H-1;y++) for(let x=1;x<W-1;x++) {
      const k=x+W*y;
      pass[k]=h.rules.terrainSpeed[h.map.terrain[k]]>0 ? 1 : 0;
    }
    routes=goals.map(field);
    const [sx,sy]=h.map.spawns[h.side], [ex,ey]=h.map.spawns[1-h.side];
    oppBase={x:(ex+.5)*F, y:(ey+.5)*F};
    // Some plazas have an isolated centre. Leave those assignments out
    // instead of repeatedly commanding a drive into a wall.
    const ordered=goals.map((_,i)=>i).filter(i=>routes[i][sx+W*sy]!==65535).sort((a,b)=>goals[b].weight-goals[a].weight ||
      routes[a][sx+W*sy]-routes[b][sx+W*sy]);
    priority=ordered[0]??0; flank=ordered[1]??priority;
    role={};
    h.units.forEach((u,i)=>{
      const goal=i===2?flank:priority;
      role[u.id]={goal, bias:i===1?5:-5, jam:0, reverse:0, next:0, turnOnly:0};
    });
  }

  function drive(o,u,m,cmd) {
    const p=goals[m.goal], s=spec[u.kind], remaining=dist(u,p), radius=p.radius/F;
    if (routes[m.goal][index(u.x,u.y)]===65535) return;
    const urgent=o.incoming.find(e=>dist(e,u)<3.7 && e.ticks<=24);
    if (remaining<radius-1.15 && !urgent) {
      m.jam=0;
      const face=o.contacts.find(t=>t.kind==='mbt') || o.contacts[0] || oppBase;
      cmd.steer=Math.round(F*clamp(diff(arc(face.x-u.x,face.y-u.y),u.heading)/s.turnRate,-1,1));
      return;
    }
    const x=u.x/F, y=u.y/F;
    const hx=Math.cos(u.heading*TAU/4096), hy=Math.sin(u.heading*TAU/4096);
    // Give the hull time to face down the open street after reversing.
    // Repeated backing into the same wall can lose an entire game.
    m.jam=u.blocked && o.tick>m.reverse?m.jam+1:Math.max(0,m.jam-1);
    if (m.jam>5 && o.tick>=m.reverse+48) {
      m.jam=0; m.bias=-m.bias; m.next=0;
      if (clear(x,y,x-hx*1.3,y-hy*1.3) && clear(x,y,x+hx*.8,y+hy*.8)) {
        m.reverse=o.tick+14;
      } else {
        m.turnOnly=o.tick+12;
      }
    }
    if (m.reverse>o.tick) {
      cmd.throttle=-F;cmd.steer=m.bias>0?F:-F;
      return;
    }
    if (m.next<=o.tick || u.blocked || Math.hypot(m.px-x,m.py-y)<.55) {
      waypoint(u,m); m.next=o.tick+5;
    }
    let dx=m.px-x, dy=m.py-y;
    if (urgent) {
      dx=Math.cos(u.heading*TAU/4096)*4;
      dy=Math.sin(u.heading*TAU/4096)*4;
      if (!clear(x,y,x+dx,y+dy)) { dx=p.x/F-x;dy=p.y/F-y; }
    }
    for (const f of o.units) if (f.alive && f.id!==u.id) {
      const rx=x-f.x/F, ry=y-f.y/F, d=Math.hypot(rx,ry);
      if (d>0 && d<2.6 && rx*dx+ry*dy<0) {
        const w=(2.6-d)*1.5/d;
        if (clear(x,y,x+rx*w,y+ry*w)) {dx+=rx*w;dy+=ry*w;}
      }
    }
    const delta=diff(arc(dx,dy),u.heading);
    cmd.steer=Math.round(F*clamp(delta/s.turnRate,-1,1));
    const turn=Math.abs(delta);
    const cruise=Math.min(1,Math.hypot(dx,dy)*.38+.22);
    const open=clear(x,y,x+hx*.7,y+hy*.7);
    if ((open || turn<62) && (o.tick>=m.turnOnly || turn<62)) {
      cmd.throttle=Math.round(F*cruise*clamp((810-turn)/550,0,1));
    }
  }

  function play(o,u,m) {
    const cmd={id:u.id, throttle:0, steer:0};
    drive(o,u,m,cmd);
    const gun=spec[u.kind].gun;
    let best=-Infinity, target;
    for (const t of o.contacts) {
      if (t.kind==='drone' && !gun.antiAir) continue;
      const r=dist(u,t), local=t.seenBy.includes(u.id);
      const merit=(r*F<=gun.maxRange?55:0)+(local?15:0) - r - t.hpFrac/F*9 +
        ({mbt:18,missile:17,artillery:14,apc:13,drone:10}[t.kind]||6);
      if (merit>best) {target=t;best=merit;}
    }
    const t=target||oppBase;
    if (!target || !gun.shellSpeed) {cmd.aimAt=[t.x,t.y];return cmd;}
    const travel=Math.hypot(t.x-u.x,t.y-u.y)/gun.shellSpeed;
    const lead=(t.speed||0)*travel;
    const tx=clamp(Math.round(t.x+Math.cos(t.heading*TAU/4096)*lead),0,W*F-1);
    const ty=clamp(Math.round(t.y+Math.sin(t.heading*TAU/4096)*lead),0,H*F-1);
    cmd.aimAt=[tx,ty];
    const dx=tx-u.x,dy=ty-u.y,len=Math.hypot(dx,dy);
    if (u.reload>0 || u.ammo===0 || len>gun.maxRange || len===0) return cmd;
    if (!t.seenBy.includes(u.id) && !clear(u.x/F,u.y/F,tx/F,ty/F)) return cmd;
    for (const f of o.units) if (f.alive && f.id!==u.id) {
      const fx=f.x-u.x, fy=f.y-u.y, k=(fx*dx+fy*dy)/(len*len);
      if (k>0 && k<1.03 && Math.abs(fx*dy-fy*dx)<len*(spec[f.kind].radius+.25*F)) return cmd;
    }
    if (Math.abs(diff(arc(dx,dy),u.turret))<=gun.aimTolerance) {
      cmd.fire=true;
    }
    return cmd;
  }

  function tick(o) {
    if (!o.canMove) return {units:[]};
    const live=o.units.filter(u=>u.alive);
    if (live.length && !live.some(u=>role[u.id].goal===priority)) {
      const m=role[live[0].id];m.goal=priority; m.next=0;
    }
    return {units:live.map(u=>play(o,u,role[u.id]))};
  }
  return {draft(){return ['mbt','mbt','apc'];},hello,tick};
})();
