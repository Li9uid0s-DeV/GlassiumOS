import slopeCover from '../../assets/images/game_slope_3d_1797591745048.jpg';
import glasiaCover from '../../assets/images/game_glasia_dungeons_1797591748051.jpg';
import fpsCover from '../../assets/images/game_cyber_arena_fps_1797591748640.jpg';
import racingCover from '../../assets/images/game_apex_drift_racing_1797591749221.jpg';
import horrorCover from '../../assets/images/game_hollow_station_horror_1797591751081.jpg';
import rhythmCover from '../../assets/images/game_lumina_rhythm_1797591749361.jpg';
import { CustomRegisteredGame, loadCustomRegisteredGames } from '../cloudSyncService';

export type GameCategory =
  | 'FPS'
  | 'RPG'
  | 'Action'
  | 'Racing'
  | 'Puzzle'
  | 'Horror'
  | 'Rhythm';

export type GameEngineType = 'HTML5' | 'Unity';

export interface GameHubItem {
  id: string;
  title: string;
  titleJa?: string;
  shortDescription: string;
  shortDescriptionJa: string;
  fullDescription: string;
  fullDescriptionJa: string;
  controls: string;
  controlsJa: string;
  coverImage: string;
  screenshots: string[];
  icon: string;
  category: GameCategory;
  engineType: GameEngineType;
  url: string;
  htmlContent?: string;
  nativeMode?: 'velocity' | 'maze' | '2048' | 'puzzles';
  isRecommended: boolean;
  tags: string[];
  accentHex: string;
}

function makeSvgArtwork(
  title: string,
  subtitle: string,
  c1: string,
  c2: string,
  c3: string,
  motif: 'grid' | 'rings' | 'hex' | 'wave' | 'blocks'
): string {
  const deco =
    motif === 'grid'
      ? `<path d="M0 240 L640 240 M0 280 L640 280 M0 320 L640 320 M160 180 L40 400 M320 180 L320 400 M480 180 L600 400" stroke="${c3}" stroke-opacity="0.35" stroke-width="1.5"/>`
      : motif === 'rings'
        ? `<circle cx="470" cy="185" r="120" fill="none" stroke="${c3}" stroke-opacity="0.45" stroke-width="2"/><circle cx="470" cy="185" r="78" fill="none" stroke="${c3}" stroke-opacity="0.65" stroke-width="3"/><circle cx="470" cy="185" r="34" fill="${c3}" fill-opacity="0.25"/>`
        : motif === 'hex'
          ? `<polygon points="480,90 555,135 555,225 480,270 405,225 405,135" fill="none" stroke="${c3}" stroke-opacity="0.55" stroke-width="3"/><polygon points="480,122 528,150 528,210 480,238 432,210 432,150" fill="${c3}" fill-opacity="0.16" stroke="${c3}" stroke-opacity="0.7" stroke-width="2"/>`
          : motif === 'blocks'
            ? `<rect x="370" y="96" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.22" stroke="${c3}" stroke-opacity="0.6"/><rect x="438" y="96" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.42" stroke="${c3}" stroke-opacity="0.8"/><rect x="506" y="96" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.15" stroke="${c3}" stroke-opacity="0.5"/><rect x="438" y="164" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.3" stroke="${c3}" stroke-opacity="0.7"/><rect x="506" y="164" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.55" stroke="${c3}"/>`
            : `<path d="M0 260 Q160 170 320 250 T640 230" fill="none" stroke="${c3}" stroke-opacity="0.65" stroke-width="3"/><path d="M0 295 Q160 205 320 285 T640 265" fill="none" stroke="${c3}" stroke-opacity="0.35" stroke-width="2"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="#060913"/>
      </linearGradient>
      <radialGradient id="glow" cx="72%" cy="42%" r="48%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="400" fill="url(#bg)"/>
    <rect width="640" height="400" fill="url(#glow)"/>
    ${deco}
    <text x="42" y="290" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="36" font-weight="800" letter-spacing="-0.5">${title}</text>
    <text x="44" y="324" fill="rgba(255,255,255,0.68)" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="500">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Self-contained high-craft interactive HTML5 / WebGL games for instant zero-block playback
const AURORA_FPS_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#050811;color:#fff;font-family:system-ui,sans-serif;overflow:hidden;user-select:none}canvas{display:block;width:100vw;height:100vh;cursor:crosshair}#hud{position:fixed;top:16px;left:16px;display:flex;gap:14px;font-variant-numeric:tabular-nums;background:rgba(10,16,30,.65);backdrop-filter:blur(14px);padding:10px 16px;border-radius:14px;box-shadow:inset 0 1px 0 rgba(255,255,255,.15),0 8px 24px rgba(0,0,0,.45)}#msg{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);font-size:12px;color:rgba(255,255,255,.72);background:rgba(0,0,0,.45);padding:6px 14px;border-radius:999px}</style></head><body><div id="hud"><div>SCORE <b id="sc">0</b></div><div>COMBO <b id="cb">x1</b></div><div>ACC <b id="ac">100%</b></div><div>TIME <b id="tm">60</b>s</div></div><div id="msg">Click targets to neutralize · Space to reset</div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w,h,sc=0,cb=1,hits=0,shots=0,tm=60,targets=[],sparks=[],mx=0,my=0;
function rs(){w=c.width=innerWidth;h=c.height=innerHeight}rs();addEventListener('resize',rs);
function spawn(){const r=22+Math.random()*22;targets.push({x:80+Math.random()*(w-160),y:90+Math.random()*(h-180),vx:(Math.random()-.5)*2.4,vy:(Math.random()-.5)*1.8,r,hp:1,hue:185+Math.random()*50,life:1})}
for(let i=0;i<6;i++)spawn();
setInterval(()=>{if(tm>0){tm--;document.getElementById('tm').textContent=tm}},1000);
addEventListener('mousemove',e=>{mx=e.clientX;my=e.clientY});
addEventListener('keydown',e=>{if(e.code==='Space'){sc=0;cb=1;hits=0;shots=0;tm=60;targets=[];for(let i=0;i<6;i++)spawn();}});
c.addEventListener('pointerdown',e=>{if(tm<=0)return;shots++;let hit=false;for(let i=targets.length-1;i>=0;i--){const t=targets[i],d=Math.hypot(e.clientX-t.x,e.clientY-t.y);if(d<=t.r+6){hit=true;hits++;sc+=100*cb;cb=Math.min(12,cb+1);for(let k=0;k<14;k++){const a=Math.random()*6.28,sp=2+Math.random()*5;sparks.push({x:t.x,y:t.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:1,hue:t.hue})}targets.splice(i,1);spawn();break}}if(!hit)cb=1;document.getElementById('sc').textContent=sc;document.getElementById('cb').textContent='x'+cb;document.getElementById('ac').textContent=Math.round((hits/Math.max(1,shots))*100)+'%'});
function loop(){requestAnimationFrame(loop);x.fillStyle='#060b16';x.fillRect(0,0,w,h);x.strokeStyle='rgba(56,189,248,0.07)';x.lineWidth=1;for(let gx=0;gx<w;gx+=48){x.beginPath();x.moveTo(gx,0);x.lineTo(gx,h);x.stroke()}for(let gy=0;gy<h;gy+=48){x.beginPath();x.moveTo(0,gy);x.lineTo(w,gy);x.stroke()}
targets.forEach(t=>{t.x+=t.vx;t.y+=t.vy;if(t.x<t.r||t.x>w-t.r)t.vx*=-1;if(t.y<70+t.r||t.y>h-t.r)t.vy*=-1;const g=x.createRadialGradient(t.x,t.y,2,t.x,t.y,t.r);g.addColorStop(0,'#fff');g.addColorStop(.35,'hsla('+t.hue+',95%,62%,.9)');g.addColorStop(1,'hsla('+t.hue+',95%,52%,0)');x.fillStyle=g;x.beginPath();x.arc(t.x,t.y,t.r,0,6.28);x.fill();x.strokeStyle='rgba(255,255,255,.8)';x.lineWidth=2;x.beginPath();x.arc(t.x,t.y,t.r*.65,0,6.28);x.stroke()});
for(let i=sparks.length-1;i>=0;i--){const s=sparks[i];s.x+=s.vx;s.y+=s.vy;s.life-=.04;if(s.life<=0){sparks.splice(i,1);continue}x.fillStyle='hsla('+s.hue+',100%,72%,'+s.life+')';x.fillRect(s.x,s.y,3,3)}
x.strokeStyle='rgba(56,189,248,.9)';x.lineWidth=1.5;x.beginPath();x.arc(mx,my,14,0,6.28);x.moveTo(mx-22,my);x.lineTo(mx-8,my);x.moveTo(mx+8,my);x.lineTo(mx+22,my);x.moveTo(mx,my-22);x.lineTo(mx,my-8);x.moveTo(mx,my+8);x.lineTo(mx,my+22);x.stroke()}
loop();</script></body></html>`;

const NIGHT_DRIFT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#05070e;color:#fff;font-family:system-ui,sans-serif;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#hud{position:fixed;top:16px;left:16px;display:flex;gap:16px;font-variant-numeric:tabular-nums;background:rgba(10,14,26,.7);backdrop-filter:blur(14px);padding:10px 16px;border-radius:14px;box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}</style></head><body><div id="hud"><div>SPEED <b id="sp">180</b> km/h</div><div>DRIFT <b id="sc">0</b></div><div>LANE <b>A / D or ← / →</b></div></div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w,h,px=0,vx=0,sc=0,spd=210,t=0,cars=[],keys={};
function rs(){w=c.width=innerWidth;h=c.height=innerHeight}rs();addEventListener('resize',rs);
addEventListener('keydown',e=>keys[e.code]=true);addEventListener('keyup',e=>keys[e.code]=false);
function spawnCar(){cars.push({lane:(Math.random()*2-1)*.72,z:1,color:['#fb7185','#38bdf8','#fbbf24','#a78bfa'][Math.floor(Math.random()*4)]})}
setInterval(()=>{if(cars.length<7)spawnCar()},900);
function loop(){requestAnimationFrame(loop);t+=.03;const steer=(keys.ArrowLeft||keys.KeyA?-1:0)+(keys.ArrowRight||keys.KeyD?1:0);vx=vx*.85+steer*.007;px=Math.max(-.82,Math.min(.82,px+vx));spd=Math.min(340,spd+.05);sc+=Math.round(spd*.05+(Math.abs(vx)>.01?18:0));
x.fillStyle='#050812';x.fillRect(0,0,w,h);const hy=h*.38;const g=x.createLinearGradient(0,0,0,hy);g.addColorStop(0,'#090f24');g.addColorStop(1,'#1a1438');x.fillStyle=g;x.fillRect(0,0,w,hy);
const curve=Math.sin(t*.45)*w*.14;
x.fillStyle='#101524';x.beginPath();x.moveTo(w*.5+curve-40,hy);x.lineTo(w*.5+curve+40,hy);x.lineTo(w*.92,h);x.lineTo(w*.08,h);x.closePath();x.fill();
for(let i=0;i<14;i++){const p=((i/14+(t*1.2)%1)%1),y=hy+Math.pow(p,2.1)*(h-hy),rw=40+Math.pow(p,2.1)*(w*.42);x.strokeStyle='rgba(251,191,36,'+(p*.7)+')';x.lineWidth=2+p*4;x.beginPath();x.moveTo(w*.5+curve*(1-p),y);x.lineTo(w*.5+curve*(1-p),y+10*p);x.stroke();x.strokeStyle='rgba(56,189,248,'+(p*.55)+')';x.beginPath();x.moveTo(w*.5+curve*(1-p)-rw,y);x.lineTo(w*.5+curve*(1-p)-rw,y+6);x.moveTo(w*.5+curve*(1-p)+rw,y);x.lineTo(w*.5+curve*(1-p)+rw,y+6);x.stroke()}
for(let i=cars.length-1;i>=0;i--){const o=cars[i];o.z-=.012*(spd/200);if(o.z<=.02){cars.splice(i,1);continue}const p=1-o.z,y=hy+Math.pow(p,2.1)*(h-hy),rw=40+Math.pow(p,2.1)*(w*.42),cx=w*.5+curve*(1-p)+o.lane*rw,sz=10+p*46;x.fillStyle=o.color;x.fillRect(cx-sz*.5,y-sz*.6,sz,sz*.6);if(p>.84&&Math.abs(o.lane-px)<.22){spd=150;sc=Math.max(0,sc-500);cars.splice(i,1)}}
const carX=w*.5+px*(w*.36),carY=h-74;x.save();x.translate(carX,carY);x.rotate(vx*4);x.fillStyle='#0f172a';x.fillRect(-28,-42,56,74);x.fillStyle='#f97316';x.fillRect(-24,24,16,6);x.fillRect(8,24,16,6);x.fillStyle='#38bdf8';x.fillRect(-20,-26,40,22);x.restore();
document.getElementById('sp').textContent=Math.round(spd);document.getElementById('sc').textContent=sc}
loop();</script></body></html>`;

const LUMINA_RHYTHM_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#050712;color:#fff;font-family:system-ui,sans-serif;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#hud{position:fixed;top:16px;left:16px;display:flex;gap:16px;font-variant-numeric:tabular-nums;background:rgba(10,14,28,.7);backdrop-filter:blur(14px);padding:10px 16px;border-radius:14px;box-shadow:inset 0 1px 0 rgba(255,255,255,.15)}</style></head><body><div id="hud"><div>SCORE <b id="sc">0</b></div><div>COMBO <b id="cb">0</b></div><div>KEYS <b>D · F · J · K</b></div><div id="jd" style="color:#38bdf8;font-weight:700">READY</div></div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d'),K=['KeyD','KeyF','KeyJ','KeyK'],L=['D','F','J','K'],COL=['#38bdf8','#f59e0b','#a78bfa','#34d399'];
let w,h,notes=[],sc=0,cb=0,flash=[0,0,0,0],ac=null;
function rs(){w=c.width=innerWidth;h=c.height=innerHeight}rs();addEventListener('resize',rs);
function beep(f){try{if(!ac)ac=new(window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(.14,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.18);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+.19)}catch{}}
setInterval(()=>{const lane=Math.floor(Math.random()*4);notes.push({lane,y:-30,hit:false})},420);
function hitLane(li){flash[li]=1;const jy=h-96;let best=-1,bd=999;notes.forEach((n,i)=>{if(n.lane===li&&!n.hit){const d=Math.abs(n.y-jy);if(d<bd){bd=d;best=i}}});if(best>=0&&bd<66){notes[best].hit=true;const perf=bd<26;sc+=perf?300:150;cb++;document.getElementById('jd').textContent=perf?'PERFECT':'GREAT';beep([330,392,440,523][li])}else{cb=0;document.getElementById('jd').textContent='MISS'}document.getElementById('sc').textContent=sc;document.getElementById('cb').textContent=cb}
addEventListener('keydown',e=>{const i=K.indexOf(e.code);if(i>=0)hitLane(i)});
c.addEventListener('pointerdown',e=>{const lw=Math.min(440,w*.8)/4,sx=(w-lw*4)/2,li=Math.floor((e.clientX-sx)/lw);if(li>=0&&li<4)hitLane(li)});
function loop(){requestAnimationFrame(loop);x.fillStyle='#050814';x.fillRect(0,0,w,h);const tw=Math.min(440,w*.8),lw=tw/4,sx=(w-tw)/2,jy=h-96;
for(let i=0;i<4;i++){flash[i]=Math.max(0,flash[i]-.08);x.fillStyle='rgba(255,255,255,'+(0.03+flash[i]*.18)+')';x.fillRect(sx+i*lw+4,0,lw-8,h);x.fillStyle='rgba(255,255,255,.55)';x.font='700 18px system-ui';x.textAlign='center';x.fillText(L[i],sx+i*lw+lw/2,jy+44)}
x.strokeStyle='rgba(255,255,255,.45)';x.lineWidth=3;x.beginPath();x.moveTo(sx,jy);x.lineTo(sx+tw,jy);x.stroke();
for(let i=notes.length-1;i>=0;i--){const n=notes[i];n.y+=6.2;if(n.hit||n.y>h+30){if(!n.hit&&n.y>h+20){cb=0;document.getElementById('cb').textContent=0}notes.splice(i,1);continue}const nx=sx+n.lane*lw+12;x.fillStyle=COL[n.lane];x.shadowColor=COL[n.lane];x.shadowBlur=16;x.fillRect(nx,n.y-10,lw-24,20);x.shadowBlur=0}}
loop();</script></body></html>`;

const ABYSS_HORROR_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#020408;color:#d6e4f0;font-family:system-ui,sans-serif;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#hud{position:fixed;top:16px;left:16px;display:flex;gap:14px;font-variant-numeric:tabular-nums;background:rgba(4,8,16,.75);backdrop-filter:blur(12px);padding:10px 16px;border-radius:14px;box-shadow:inset 0 1px 0 rgba(255,255,255,.12)}</style></head><body><div id="hud"><div>KEYS <b id="ky">0 / 5</b></div><div>BATTERY <b id="bt">100%</b></div><div>WASD / Mouse Flashlight</div></div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w,h,px=240,py=240,mx=400,my=300,keys={},bat=100,got=0;
function rs(){w=c.width=innerWidth;h=c.height=innerHeight}rs();addEventListener('resize',rs);
addEventListener('keydown',e=>keys[e.code]=true);addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('mousemove',e=>{mx=e.clientX;my=e.clientY});
const items=Array.from({length:5},(_,i)=>({x:120+Math.random()*(innerWidth-240),y:120+Math.random()*(innerHeight-240),taken:false,id:i}));
let ghost={x:innerWidth-140,y:innerHeight-140};
function loop(){requestAnimationFrame(loop);const sp=3.2;if(keys.KeyW||keys.ArrowUp)py-=sp;if(keys.KeyS||keys.ArrowDown)py+=sp;if(keys.KeyA||keys.ArrowLeft)px-=sp;if(keys.KeyD||keys.ArrowRight)px+=sp;
px=Math.max(24,Math.min(w-24,px));py=Math.max(24,Math.min(h-24,py));
const ang=Math.atan2(my-py,mx-px);
const dg=Math.hypot(px-ghost.x,py-ghost.y);ghost.x+=(px-ghost.x)/Math.max(1,dg)*1.15;ghost.y+=(py-ghost.y)/Math.max(1,dg)*1.15;
if(dg<22){px=w/2;py=h/2;ghost={x:80,y:80};bat=Math.max(10,bat-20)}
bat=Math.max(15,bat-.015);
x.fillStyle='#020409';x.fillRect(0,0,w,h);
x.save();x.beginPath();x.moveTo(px,py);x.arc(px,py,280*(bat/100),ang-.42,ang+.42);x.closePath();const lg=x.createRadialGradient(px,py,12,px,py,280);lg.addColorStop(0,'rgba(186,230,253,.32)');lg.addColorStop(1,'rgba(14,165,233,0)');x.fillStyle=lg;x.fill();x.clip();
x.strokeStyle='rgba(148,163,184,.16)';for(let gx=0;gx<w;gx+=44){x.beginPath();x.moveTo(gx,0);x.lineTo(gx,h);x.stroke()}for(let gy=0;gy<h;gy+=44){x.beginPath();x.moveTo(0,gy);x.lineTo(w,gy);x.stroke()}
items.forEach(it=>{if(it.taken)return;if(Math.hypot(px-it.x,py-it.y)<26){it.taken=true;got++;bat=Math.min(100,bat+18);document.getElementById('ky').textContent=got+' / 5'}x.fillStyle='#fbbf24';x.beginPath();x.arc(it.x,it.y,8,0,6.28);x.fill()});
x.fillStyle='rgba(244,63,94,.85)';x.beginPath();x.arc(ghost.x,ghost.y,14,0,6.28);x.fill();
x.restore();
x.fillStyle='#e2e8f0';x.beginPath();x.arc(px,py,9,0,6.28);x.fill();
document.getElementById('bt').textContent=Math.round(bat)+'%'}
loop();</script></body></html>`;

const PRISM_BREAKOUT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#050814;color:#fff;font-family:system-ui,sans-serif;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#hud{position:fixed;top:16px;left:16px;display:flex;gap:14px;font-variant-numeric:tabular-nums;background:rgba(10,16,30,.7);backdrop-filter:blur(14px);padding:10px 16px;border-radius:14px}</style></head><body><div id="hud"><div>SCORE <b id="sc">0</b></div><div>MOVE <b>Mouse / Touch</b></div></div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w,h,px=300,bx=300,by=300,vx=4.5,vy=-4.5,sc=0,bricks=[];
function rs(){w=c.width=innerWidth;h=c.height=innerHeight;px=w/2}rs();addEventListener('resize',rs);
function init(){bricks=[];const cols=9,rows=5,bw=(w-140)/cols;for(let r=0;r<rows;r++)for(let col=0;col<cols;col++)bricks.push({x:70+col*bw+4,y:86+r*28,w:bw-8,h:18,alive:true,hue:185+r*28})}init();
addEventListener('pointermove',e=>px=Math.max(60,Math.min(w-60,e.clientX)));
function loop(){requestAnimationFrame(loop);x.fillStyle='#050814';x.fillRect(0,0,w,h);bx+=vx;by+=vy;if(bx<10||bx>w-10)vx*=-1;if(by<10)vy*=-1;
if(by>h-58&&by<h-36&&Math.abs(bx-px)<68){vy=-Math.abs(vy);vx=(bx-px)*.11}
if(by>h+20){bx=w/2;by=h*.65;vx=4.2;vy=-4.2}
bricks.forEach(b=>{if(!b.alive)return;if(bx>b.x&&bx<b.x+b.w&&by>b.y&&by<b.y+b.h){b.alive=false;vy*=-1;sc+=100;document.getElementById('sc').textContent=sc}x.fillStyle='hsl('+b.hue+',88%,60%)';x.fillRect(b.x,b.y,b.w,b.h)});
if(bricks.every(b=>!b.alive))init();
x.fillStyle='#38bdf8';x.fillRect(px-64,h-48,128,12);x.fillStyle='#fff';x.beginPath();x.arc(bx,by,8,0,6.28);x.fill()}
loop();</script></body></html>`;

const STARLIGHT_VECTOR_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#040711;color:#fff;font-family:system-ui,sans-serif;overflow:hidden}canvas{display:block;width:100vw;height:100vh}#hud{position:fixed;top:16px;left:16px;display:flex;gap:14px;font-variant-numeric:tabular-nums;background:rgba(10,16,30,.7);backdrop-filter:blur(14px);padding:10px 16px;border-radius:14px}</style></head><body><div id="hud"><div>SCORE <b id="sc">0</b></div><div>CONTROLS <b>WASD / Arrows + Space</b></div></div><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let w,h,sx=400,sy=300,ang=-1.57,vx=0,vy=0,sc=0,keys={},bl=[],as=[];
function rs(){w=c.width=innerWidth;h=c.height=innerHeight;sx=w/2;sy=h/2}rs();addEventListener('resize',rs);
addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='Space')bl.push({x:sx+Math.cos(ang)*16,y:sy+Math.sin(ang)*16,vx:Math.cos(ang)*9,vy:Math.sin(ang)*9,l:55})});
addEventListener('keyup',e=>keys[e.code]=false);
function spawn(){as.push({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*2.4,vy:(Math.random()-.5)*2.4,r:18+Math.random()*24})}
for(let i=0;i<9;i++)spawn();
function loop(){requestAnimationFrame(loop);x.fillStyle='#040711';x.fillRect(0,0,w,h);
if(keys.ArrowLeft||keys.KeyA)ang-=.07;if(keys.ArrowRight||keys.KeyD)ang+=.07;
if(keys.ArrowUp||keys.KeyW){vx+=Math.cos(ang)*.22;vy+=Math.sin(ang)*.22}
vx*=.985;vy*=.985;sx=(sx+vx+w)%w;sy=(sy+vy+h)%h;
x.save();x.translate(sx,sy);x.rotate(ang);x.strokeStyle='#38bdf8';x.lineWidth=2.5;x.beginPath();x.moveTo(16,0);x.lineTo(-12,-10);x.lineTo(-7,0);x.lineTo(-12,10);x.closePath();x.stroke();x.restore();
for(let i=bl.length-1;i>=0;i--){const b=bl[i];b.x+=b.vx;b.y+=b.vy;b.l--;if(b.l<=0){bl.splice(i,1);continue}x.fillStyle='#f8fafc';x.beginPath();x.arc(b.x,b.y,2.5,0,6.28);x.fill()}
for(let i=as.length-1;i>=0;i--){const a=as[i];a.x=(a.x+a.vx+w)%w;a.y=(a.y+a.vy+h)%h;x.strokeStyle='rgba(167,139,250,.85)';x.lineWidth=2;x.beginPath();x.arc(a.x,a.y,a.r,0,6.28);x.stroke();
for(let j=bl.length-1;j>=0;j--){if(Math.hypot(a.x-bl[j].x,a.y-bl[j].y)<a.r){bl.splice(j,1);as.splice(i,1);sc+=150;document.getElementById('sc').textContent=sc;spawn();break}}}}
loop();</script></body></html>`;

export const CORE_GAME_CATALOG: GameHubItem[] = [
  {
    id: 'slope-3d',
    title: 'Slope 3D',
    titleJa: 'Slope 3D（高速ダウンヒル）',
    shortDescription: 'High-velocity Three.js downhill ball runner with zero-latency WASM-GC physics and endless neon tracks.',
    shortDescriptionJa: 'WASM-GC 物理演算と Three.js で描く、超高速ネオン・ダウンヒル3Dボールラン。',
    fullDescription: 'Built natively for GlassiumOS 6. Pilot a chrome orb down an infinitely generated glowing cyber slope, dodging red obstacles and chaining jumps at 300+ km/h with butter-smooth 60fps Three.js rendering.',
    fullDescriptionJa: 'GlassiumOS 6 向けに自社開発されたネイティブ 3D ランナー。無限生成される発光サイバーコースを猛スピードで滑走し、障害物をかわしながらハイスコアを更新します。',
    controls: 'A / D or ← / → to steer · Touch/Drag left & right on screen · Shift+Tab for Overlay',
    controlsJa: 'A / D または ← / → キーで左右操作 · 画面ドラッグ操作対応 · Shift+Tab でオーバーレイ',
    coverImage: slopeCover,
    screenshots: [
      slopeCover,
      makeSvgArtwork('SLOPE 3D · TURBO', '320 km/h Downhill Grid Telemetry', '#041226', '#06263d', '#22d3ee', 'grid'),
      makeSvgArtwork('SLOPE 3D · HYPER', 'Procedural Neon Jump Segments', '#081126', '#0d2e29', '#34d399', 'wave'),
    ],
    icon: 'speed',
    category: 'Racing',
    engineType: 'HTML5',
    url: 'native://velocity',
    nativeMode: 'velocity',
    isRecommended: true,
    tags: ['3D', 'Native', 'Endless', 'Runner', 'WASM'],
    accentHex: '#38bdf8',
  },
  {
    id: 'glasia-dungeons',
    title: 'Glasia Dungeons',
    titleJa: 'Glasia Dungeons（50階層3Dローグライク）',
    shortDescription: 'AAA 50-floor procedural 3D dungeon crawler featuring 120 elemental weapons, custom shaders, and boss arenas.',
    shortDescriptionJa: '全50階層・120種の属性武器・独自GLSLシェーダーを備えた本格3DローグライクRPG。',
    fullDescription: 'Explore 5 distinct elemental biomes across 50 procedurally generated 3D floors. Discover swords, spears, plasma guns, and axes from Common to OG rarity, survive wall traps and void darkness, and unlock Custom Mode by conquering LUNATIC.',
    fullDescriptionJa: '5つの属性エリアにまたがる全50階層の自動生成ダンジョンを踏破する自社開発AAA 3Dローグライク。120種の武器・スキル・ボスチェスト・図鑑・カスタムルールを搭載しています。',
    controls: 'WASD Move · Mouse Look & Left-Click Attack · E Skill · Q/Tab Inventory · 1-4 Quick Slots',
    controlsJa: 'WASD 移動 · マウス視点＆左クリック攻撃 · E 属性スキル · 1〜4 装備切替 · Shift+Tab オーバーレイ',
    coverImage: glasiaCover,
    screenshots: [
      glasiaCover,
      makeSvgArtwork('GLASIA DUNGEONS · VOID', 'Floor 30F+ Torch & Portal Biome', '#110a24', '#1e1142', '#a855f7', 'rings'),
      makeSvgArtwork('GLASIA DUNGEONS · CODEX', '120 Elemental Weapons & Skill Arcs', '#1f1208', '#331c0b', '#f59e0b', 'hex'),
    ],
    icon: 'explore',
    category: 'RPG',
    engineType: 'Unity',
    url: 'native://maze',
    nativeMode: 'maze',
    isRecommended: true,
    tags: ['RPG', 'Roguelike', '3D', 'Native', 'Dungeon'],
    accentHex: '#f59e0b',
  },
  {
    id: 'aurora-tactical-strike',
    title: 'Aurora: Tactical Strike',
    titleJa: 'Aurora: Tactical Strike（FPSアリーナ）',
    shortDescription: 'Precision tactical aim arena with combo multipliers, tracking targets, and responsive crosshair feedback.',
    shortDescriptionJa: '高精度エイムとコンボ倍率を競う近未来タクティカルFPSアリーナ。',
    fullDescription: 'Hone your flick accuracy and target tracking inside a dark brushed-titanium training hall. Chain consecutive eliminations up to 12x combo while managing accuracy percentages in a crisp 60-second competitive run.',
    fullDescriptionJa: 'ダークチタン空間のアリーナで動くターゲットを撃ち抜く競技系FPSシューター。連続命中で最大12倍のコンボ倍率と命中率スコアを伸ばします。',
    controls: 'Mouse Aim · Left Click Shoot · Space Restart Run',
    controlsJa: 'マウス照準 · 左クリック射撃 · Space リスタート',
    coverImage: fpsCover,
    screenshots: [
      fpsCover,
      makeSvgArtwork('AURORA · RANGE', '12x Combo Precision Telemetry', '#08111f', '#122238', '#38bdf8', 'rings'),
    ],
    icon: 'gps_fixed',
    category: 'FPS',
    engineType: 'Unity',
    url: 'inline://aurora-fps',
    htmlContent: AURORA_FPS_HTML,
    isRecommended: true,
    tags: ['FPS', 'Aim', 'Arena', 'Competitive'],
    accentHex: '#38bdf8',
  },
  {
    id: 'night-reign-drift',
    title: 'Night Reign: Tokyo Drift',
    titleJa: 'Night Reign: Tokyo Drift（深夜峠ドリフト）',
    shortDescription: 'Midnight rain-slicked mountain highway racer with drift scoring, traffic weaving, and high-speed curves.',
    shortDescriptionJa: '雨夜の首都高・峠コースを高速ドリフトで駆け抜けるアーケードレーシング。',
    fullDescription: 'Tear through rain-drenched midnight highways at over 300 km/h. Carve aggressive drift lines through oncoming traffic to multiply your score while maintaining peak momentum.',
    fullDescriptionJa: '時速300km超の深夜ハイウェイで対向車をかわしながらドリフトポイントを稼ぐハイスピード・レーシングゲーム。',
    controls: 'A / D or ← / → to Steer & Drift',
    controlsJa: 'A / D または ← / → キーでステアリング＆ドリフト',
    coverImage: racingCover,
    screenshots: [
      racingCover,
      makeSvgArtwork('NIGHT REIGN · TOUGE', '340 km/h Wet Asphalt Drift Run', '#0f1024', '#26142c', '#fb923c', 'wave'),
    ],
    icon: 'directions_car',
    category: 'Racing',
    engineType: 'Unity',
    url: 'inline://night-drift',
    htmlContent: NIGHT_DRIFT_HTML,
    isRecommended: true,
    tags: ['Racing', 'Drift', 'Arcade', 'Tokyo'],
    accentHex: '#fb923c',
  },
  {
    id: 'lumina-harmonic',
    title: 'Lumina Harmonic',
    titleJa: 'Lumina Harmonic（4レーン音ゲー）',
    shortDescription: 'Four-lane acoustic glass rhythm game with Web Audio harmonic synthesis and PERFECT/GREAT timing windows.',
    shortDescriptionJa: '透明ガラスのステージで響くWeb Audioシンセ連動の4レーンリズムゲーム。',
    fullDescription: 'Strike cascading luminous notes across four acoustic lanes using D, F, J, and K (or direct touch). Each accurate hit triggers real-time harmonic synth tones tuned to a clean pentatonic scale.',
    fullDescriptionJa: '4本のガラスレーンを流れ落ちる光ノーツを D / F / J / K（またはタップ）でタイミングよく叩く本格リズムゲーム。ヒットごとに透明感のある倍音シンセが鳴り響きます。',
    controls: 'D / F / J / K Keys or Click/Tap 4 Lanes',
    controlsJa: 'D / F / J / K キー または 4レーン直接タップ',
    coverImage: rhythmCover,
    screenshots: [
      rhythmCover,
      makeSvgArtwork('LUMINA · STAGE', '4-Lane Harmonic Timing Engine', '#0a1026', '#1c193d', '#f59e0b', 'wave'),
    ],
    icon: 'music_note',
    category: 'Rhythm',
    engineType: 'HTML5',
    url: 'inline://lumina-rhythm',
    htmlContent: LUMINA_RHYTHM_HTML,
    isRecommended: true,
    tags: ['Rhythm', 'Music', '4-Key', 'Audio'],
    accentHex: '#fbbf24',
  },
  {
    id: 'the-abyss-within',
    title: 'The Abyss Within',
    titleJa: 'The Abyss Within（深海サバイバルホラー）',
    shortDescription: 'Dynamic flashlight stealth horror inside a flooded deep-sea station—collect 5 keycards before the stalker finds you.',
    shortDescriptionJa: '懐中電灯の狭い視界だけで深海施設から5つのキーカードを回収するステルスホラー。',
    fullDescription: 'Navigate pitch-black research corridors using a directional flashlight cone whose battery slowly drains. Listen closely, locate all 5 emergency keycards to recharge your light, and evade the entity lurking in the mist.',
    fullDescriptionJa: '暗闇の深海研究施設を懐中電灯の光だけで探索するサバイバルホラー。バッテリー残量に気を配りながら、闇から迫る存在を回避して5枚のキーカードを回収してください。',
    controls: 'WASD / Arrows Move · Mouse Aim Flashlight',
    controlsJa: 'WASD / 矢印キー移動 · マウスで懐中電灯の照射方向を操作',
    coverImage: horrorCover,
    screenshots: [
      horrorCover,
      makeSvgArtwork('ABYSS · ZONE 9A', 'Dynamic Cone Lighting & Stalker AI', '#040912', '#101d28', '#38bdf8', 'grid'),
    ],
    icon: 'visibility',
    category: 'Horror',
    engineType: 'HTML5',
    url: 'inline://abyss-horror',
    htmlContent: ABYSS_HORROR_HTML,
    isRecommended: true,
    tags: ['Horror', 'Stealth', 'Survival', 'Dark'],
    accentHex: '#f43f5e',
  },
  {
    id: 'glassium-2048',
    title: '2048 Glass Edition',
    titleJa: '2048 Glass Edition（数字パズル）',
    shortDescription: 'Classic tile-merging logic puzzle reimagined with crisp Liquid Glass tiles and cloud high-score sync.',
    shortDescriptionJa: 'Liquid Glass の美しいタイルで楽しむ定番2048ロジックパズル。',
    fullDescription: 'Slide numbered glass tiles across a 4x4 grid to merge matching powers of two and reach the 2048 monolith. Supports full keyboard controls and automatic cloud progress persistence.',
    fullDescriptionJa: '4×4 の盤面で同じ数字のガラスタイルを結合して 2048 を目指す洗練されたロジックパズル。キーボード操作とクラウドスコア同期に対応します。',
    controls: 'Arrow Keys or WASD to Slide Tiles',
    controlsJa: '矢印キー または WASD でタイルをスライド',
    coverImage: makeSvgArtwork('2048 GLASS', 'Minimalist Number Merging Strategy', '#0c1528', '#162544', '#38bdf8', 'blocks'),
    screenshots: [
      makeSvgArtwork('2048 GLASS', '4×4 Luminous Tile Grid', '#0c1528', '#162544', '#38bdf8', 'blocks'),
    ],
    icon: 'grid_view',
    category: 'Puzzle',
    engineType: 'HTML5',
    url: 'native://2048',
    nativeMode: '2048',
    isRecommended: true,
    tags: ['Puzzle', 'Strategy', 'Logic', 'Native'],
    accentHex: '#38bdf8',
  },
  {
    id: 'glassium-puzzles',
    title: 'Glassium Puzzle Suite',
    titleJa: 'Glassium パズルコレクション',
    shortDescription: 'Curated collection of Minesweeper, Sudoku, Memory Match, Tic-Tac-Toe, and Speed Typing challenges.',
    shortDescriptionJa: 'マインスイーパー・数独・神経衰弱・タイピングを1つにまとめた知育パズル集。',
    fullDescription: 'Switch seamlessly between five precision logic and reflex puzzles tailored for quick breaks on GlassiumOS 6, including Minesweeper, Sudoku, Memory Cards, Tic-Tac-Toe, and Typing Sprint.',
    fullDescriptionJa: 'マインスイーパー、数独、メモリーマッチ、三目並べ、スピードタイピングの5種の定番パズルをいつでも快適に遊べる内蔵コレクション。',
    controls: 'Mouse Click & Keyboard Input per Puzzle',
    controlsJa: 'マウスクリック ＆ キーボード入力（各パズル対応）',
    coverImage: makeSvgArtwork('PUZZLE SUITE', 'Minesweeper · Sudoku · Memory · Typing', '#0e1326', '#1e1b4b', '#818cf8', 'hex'),
    screenshots: [
      makeSvgArtwork('PUZZLE SUITE', '5 Classic Mind Games Built In', '#0e1326', '#1e1b4b', '#818cf8', 'hex'),
    ],
    icon: 'extension',
    category: 'Puzzle',
    engineType: 'HTML5',
    url: 'native://puzzles',
    nativeMode: 'puzzles',
    isRecommended: false,
    tags: ['Puzzle', 'Sudoku', 'Minesweeper', 'Native'],
    accentHex: '#818cf8',
  },
  {
    id: 'prism-breaker',
    title: 'Prism Breaker',
    titleJa: 'Prism Breaker（光学ブロック崩し）',
    shortDescription: 'Refractive arcade brick breaker with crisp paddle physics and multi-tier chromatic prism walls.',
    shortDescriptionJa: '多層プリズムブロックを爽快に砕くアーケード・アクション。',
    fullDescription: 'Deflect a hyper-luminous photon sphere into cascading rows of chromatic prism blocks. Angle shots off paddle edges to carve tunnels and clear infinite waves.',
    fullDescriptionJa: '光球をパドルで弾き返し、多層プリズムブロックを連続破壊する爽快アーケードアクション。',
    controls: 'Move Mouse or Touch to Slide Paddle',
    controlsJa: 'マウス移動 または タッチドラッグでパドル操作',
    coverImage: makeSvgArtwork('PRISM BREAKER', 'Optical Arcade Action', '#091526', '#152b47', '#2dd4bf', 'blocks'),
    screenshots: [
      makeSvgArtwork('PRISM BREAKER', 'Refractive Wave Clearing', '#091526', '#152b47', '#2dd4bf', 'blocks'),
    ],
    icon: 'bolt',
    category: 'Action',
    engineType: 'HTML5',
    url: 'inline://prism-breaker',
    htmlContent: PRISM_BREAKOUT_HTML,
    isRecommended: true,
    tags: ['Action', 'Arcade', 'Retro', 'Physics'],
    accentHex: '#2dd4bf',
  },
  {
    id: 'starlight-vector',
    title: 'Starlight Vector',
    titleJa: 'Starlight Vector（宇宙ベクターアクション）',
    shortDescription: 'Zero-gravity vector space shooter with inertial thrust physics and endless asteroid fields.',
    shortDescriptionJa: '無重力慣性スラスターで小惑星帯を撃破する宇宙ベクターシューティング。',
    fullDescription: 'Command an agile vector starfighter across wrap-around deep space. Feather your thrusters to drift around incoming asteroids and clear sectors with rapid plasma bursts.',
    fullDescriptionJa: '無重力慣性を操りながら四方から迫る小惑星を撃ち砕くクラシック＆モダンな宇宙ベクターシューティング。',
    controls: 'A / D Rotate · W Thrust · Space Fire',
    controlsJa: 'A / D 旋回 · W 推進 · Space レーザー射撃',
    coverImage: makeSvgArtwork('STARLIGHT VECTOR', 'Zero-G Inertial Space Action', '#060a1c', '#1a1238', '#a78bfa', 'rings'),
    screenshots: [
      makeSvgArtwork('STARLIGHT VECTOR', 'Orbital Plasma Defense', '#060a1c', '#1a1238', '#a78bfa', 'rings'),
    ],
    icon: 'rocket_launch',
    category: 'Action',
    engineType: 'HTML5',
    url: 'inline://starlight-vector',
    htmlContent: STARLIGHT_VECTOR_HTML,
    isRecommended: true,
    tags: ['Action', 'Space', 'Shooter', 'Vector'],
    accentHex: '#a78bfa',
  },
];

export function getMergedGameCatalog(): GameHubItem[] {
  const customGames: CustomRegisteredGame[] = loadCustomRegisteredGames();
  const mappedCustom: GameHubItem[] = customGames.map((cg) => ({
    id: cg.id,
    title: cg.title,
    titleJa: cg.title,
    shortDescription: cg.shortDescription,
    shortDescriptionJa: cg.shortDescription,
    fullDescription: cg.fullDescription,
    fullDescriptionJa: cg.fullDescription,
    controls: cg.controls,
    controlsJa: cg.controls,
    coverImage: makeSvgArtwork(cg.title.slice(0, 18).toUpperCase(), `Registered from Files · ${cg.engineType}`, '#0b1324', '#1b2845', '#38bdf8', 'hex'),
    screenshots: [
      makeSvgArtwork(cg.title.slice(0, 18).toUpperCase(), `Local ${cg.engineType} Game Build`, '#0b1324', '#1b2845', '#38bdf8', 'hex'),
    ],
    icon: 'stadia_controller',
    category: cg.category,
    engineType: cg.engineType,
    url: cg.url || `local://${cg.id}`,
    htmlContent: cg.htmlContent,
    isRecommended: true,
    tags: ['Local', 'Files Import', cg.engineType],
    accentHex: '#38bdf8',
  }));
  return [...mappedCustom, ...CORE_GAME_CATALOG];
}
