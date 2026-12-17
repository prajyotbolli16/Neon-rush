(() => {
  "use strict";
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);
  const ui = {
    menu: $("menuScreen"), pause: $("pauseScreen"), over: $("gameOverScreen"),
    distance: $("distance"), best: $("best"), speed: $("speed"), status: $("statusText"),
    finalDistance: $("finalDistance"), finalNear: $("finalNear"), countdown: $("countdown"), toast: $("toast")
  };

  const W = canvas.width, H = canvas.height;
  const ROAD = { left: 250, right: 650, width: 400, lanes: 3 };
  const laneWidth = ROAD.width / ROAD.lanes;
  const colors = ["#ff3da6", "#ffc857", "#42a5ff", "#b7ff63", "#b58cff"];
  const keys = new Set();
  let state = "menu", soundOn = true, audioCtx = null, masterGain = null;
  let lastTime = 0, elapsed = 0, distance = 0, nearMisses = 0, score = 0, speed = 0;
  let best = Number(localStorage.getItem("neonRushBest") || 0);
  let spawnTimer = 0, roadOffset = 0, shake = 0, flash = 0, toastTimer = 0;
  let traffic = [], particles = [], stars = [], lastNear = new Set();
  let countdownTimer = 0, countdownValue = 3;
  const player = { x: 450, y: 475, w: 43, h: 76, vx: 0, invuln: 0, color: "#42f5e9" };
  const touch = { left: false, right: false, gas: false, brake: false };

  for (let i=0;i<80;i++) stars.push({x:Math.random()*W,y:Math.random()*H,r:Math.random()*1.5+.2,a:Math.random()*.55+.15});
  $("best").innerHTML = `${String(best).padStart(4,"0")}<span>m</span>`;
  $("speedBars").innerHTML = Array.from({length:12},()=>"<i></i>").join("");

  function initAudio(){
    if(!soundOn) return;
    try {
      if(!audioCtx){ audioCtx = new (window.AudioContext || window.webkitAudioContext)(); masterGain = audioCtx.createGain(); masterGain.gain.value=.15; masterGain.connect(audioCtx.destination); }
      if(audioCtx.state==="suspended") audioCtx.resume();
    } catch(e) { /* Audio is an enhancement; gameplay still works without it. */ }
  }
  function tone(freq=440,duration=.08,type="sine",volume=.25,slide=0){
    if(!soundOn) return; initAudio(); if(!audioCtx) return;
    const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
    osc.type=type; osc.frequency.setValueAtTime(freq,audioCtx.currentTime);
    if(slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30,freq+slide),audioCtx.currentTime+duration);
    gain.gain.setValueAtTime(volume,audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);
    osc.connect(gain); gain.connect(masterGain); osc.start(); osc.stop(audioCtx.currentTime+duration);
  }
  function engineHum(){
    if(!soundOn || !audioCtx || state!=="playing") return;
    // The continuous sound is intentionally synthesized instead of requiring an external audio file.
    if(!engineHum.osc){
      const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
      osc.type="sawtooth"; osc.frequency.value=55; gain.gain.value=.012;
      osc.connect(gain); gain.connect(masterGain); osc.start(); engineHum.osc=osc; engineHum.gain=gain;
    }
    engineHum.osc.frequency.setTargetAtTime(48+speed*.36,audioCtx.currentTime,.12);
    engineHum.gain.gain.setTargetAtTime(state==="playing"?.012:0,audioCtx.currentTime,.08);
  }
  function setScreen(which){
    ui.menu.classList.toggle("hidden",which!=="menu");
    ui.pause.classList.toggle("hidden",which!=="paused");
    ui.over.classList.toggle("hidden",which!=="over");
  }
  function resetGame(){
    distance=0;score=0;nearMisses=0;elapsed=0;speed=0;spawnTimer=.4;roadOffset=0;shake=0;flash=0;toastTimer=0;
    traffic=[];particles=[];lastNear.clear();
    player.x=450;player.y=475;player.vx=0;player.invuln=0;
    ui.distance.innerHTML='0000<span>m</span>';ui.speed.textContent="0";
    ui.status.textContent="RACE IN PROGRESS";
    startCountdown();
  }
  function startCountdown(){
    state="countdown";countdownValue=3;countdownTimer=0;ui.countdown.textContent="3";ui.countdown.classList.remove("hidden");
    setScreen("none");tone(440,.09,"square",.18);
  }
  function startGame(){initAudio();resetGame();}
  function finishGame(){
    if(state==="over") return;
    state="over";shake=13;flash=.8;tone(120,.4,"sawtooth",.35,-80);
    const final=Math.floor(distance);
    if(final>best){best=final;localStorage.setItem("neonRushBest",String(best));ui.best.innerHTML=`${String(best).padStart(4,"0")}<span>m</span>`;}
    ui.finalDistance.textContent=`${final} m`;ui.finalNear.textContent=String(nearMisses);ui.status.textContent="RUN COMPLETE";
    setScreen("over");
  }
  function pauseGame(){
    if(state==="playing"){state="paused";ui.status.textContent="PAUSED";setScreen("paused");tone(330,.08,"triangle");}
    else if(state==="paused"){state="playing";ui.status.textContent="RACE IN PROGRESS";setScreen("none");lastTime=performance.now();tone(520,.08,"triangle");}
  }
  function laneCenter(lane){return ROAD.left+laneWidth*(lane+.5);}
  function spawnTraffic(){
    const lane=Math.floor(Math.random()*3);
    if(traffic.some(c=>c.lane===lane && c.y<155)) return;
    const w=40+Math.random()*5,h=69+Math.random()*8;
    traffic.push({x:laneCenter(lane),y:-h-10,w,h,lane,color:colors[Math.floor(Math.random()*colors.length)],speed:Math.random()*65+20,passed:false,nearChecked:false});
  }
  function addParticles(x,y,count,color,power=1){
    for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,sp=(Math.random()*190+30)*power;particles.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:.35+Math.random()*.65,max:.7,color,size:Math.random()*3+1});}
  }
  function roundedRect(c,x,y,w,h,r){
    c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();
  }
  function drawCar(c,x,y,w,h,color,isPlayer=false){
    c.save();c.translate(x,y);
    c.shadowColor=color;c.shadowBlur=isPlayer?20:8;
    roundedRect(c,-w/2,-h/2,w,h,9);c.fillStyle=color;c.fill();
    c.shadowBlur=0;
    // Cabin and windshield
    roundedRect(c,-w*.34,-h*.28,w*.68,h*.36,6);c.fillStyle=isPlayer?"#102b38":"#171a2b";c.fill();
    roundedRect(c,-w*.31,h*.16,w*.62,h*.19,4);c.fillStyle=isPlayer?"#1a5360":"#35354b";c.fill();
    c.fillStyle=isPlayer?"#bafffb":"#fff0c4";
    c.fillRect(-w*.38,-h*.43,w*.22,4);c.fillRect(w*.16,-h*.43,w*.22,4);
    c.fillStyle="#ff416f";c.fillRect(-w*.38,h*.39,w*.22,4);c.fillRect(w*.16,h*.39,w*.22,4);
    c.fillStyle="#070811";c.fillRect(-w*.55,-h*.27,w*.12,h*.22);c.fillRect(w*.43,-h*.27,w*.12,h*.22);c.fillRect(-w*.55,h*.18,w*.12,h*.22);c.fillRect(w*.43,h*.18,w*.12,h*.22);
    if(isPlayer){c.strokeStyle="#e8fffd";c.globalAlpha=.7;c.lineWidth=1.5;roundedRect(c,-w/2+2,-h/2+2,w-4,h-4,8);c.stroke();}
    c.restore();
  }
  function drawRoad(dt){
    const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,"#101329");g.addColorStop(.5,"#17172b");g.addColorStop(1,"#0b0c18");ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    // Distant city silhouettes
    for(let i=0;i<25;i++){const x=i*39+(i%3)*4,h=35+(Math.sin(i*8.7)+1)*38;ctx.fillStyle=i%2?"#11142a":"#13142a";ctx.fillRect(x,130-h,25,h+130);ctx.fillStyle="#3c3970";for(let yy=145-h;yy<120;yy+=13)if((i+yy)%3!==0)ctx.fillRect(x+5,yy,3,4);}
    stars.forEach(s=>{ctx.globalAlpha=s.a;ctx.fillStyle="#c5c8ff";ctx.fillRect(s.x,s.y,s.r,s.r);});ctx.globalAlpha=1;
    ctx.fillStyle="#0a0b16";ctx.fillRect(ROAD.left,0,ROAD.width,H);
    // Road shoulder and neon edge
    ctx.fillStyle="#26203d";ctx.fillRect(ROAD.left-12,0,12,H);ctx.fillRect(ROAD.right,0,12,H);
    ctx.shadowColor="#ff3da6";ctx.shadowBlur=12;ctx.fillStyle="#ff3da6";ctx.fillRect(ROAD.left-2,0,2,H);ctx.fillRect(ROAD.right,0,2,H);ctx.shadowBlur=0;
    // Subtle road texture
    for(let i=0;i<55;i++){const y=(i*37+roadOffset*1.5)%H;const x=ROAD.left+18+((i*71)%364);ctx.fillStyle="#ffffff";ctx.globalAlpha=.035;ctx.fillRect(x,y,1,7);}ctx.globalAlpha=1;
    ctx.strokeStyle="#6e708c";ctx.lineWidth=2;ctx.setLineDash([27,25]);ctx.lineDashOffset=-roadOffset;
    for(let i=1;i<3;i++){ctx.beginPath();ctx.moveTo(ROAD.left+i*laneWidth,0);ctx.lineTo(ROAD.left+i*laneWidth,H);ctx.stroke();}
    ctx.setLineDash([]);
    // Perspective glow at road horizon
    const glow=ctx.createLinearGradient(0,0,0,H);glow.addColorStop(0,"#a855f70d");glow.addColorStop(.45,"#42f5e908");glow.addColorStop(1,"#00000000");ctx.fillStyle=glow;ctx.fillRect(ROAD.left,0,ROAD.width,H);
  }
  function update(dt){
    if(state==="countdown"){
      countdownTimer+=dt;
      const n=3-Math.floor(countdownTimer);
      if(n!==countdownValue && n>0){countdownValue=n;ui.countdown.textContent=String(n);tone(440+(3-n)*60,.08,"square",.18);}
      if(countdownTimer>=3){state="playing";ui.countdown.classList.add("hidden");ui.status.textContent="RACE IN PROGRESS";tone(700,.16,"square",.2);lastTime=performance.now();}
      return;
    }
    if(state!=="playing") return;
    elapsed+=dt;
    const baseSpeed=255+Math.min(230,distance*.12);
    const accelerating=keys.has("ArrowUp")||keys.has("w")||keys.has("W")||touch.gas;
    const braking=keys.has("ArrowDown")||keys.has("s")||keys.has("S")||touch.brake;
    const target=baseSpeed*(accelerating?1.22:1)*(braking?.58:1);
    speed+=(target-speed)*Math.min(1,dt*2.8);
    const left=keys.has("ArrowLeft")||keys.has("a")||keys.has("A")||touch.left;
    const right=keys.has("ArrowRight")||keys.has("d")||keys.has("D")||touch.right;
    const steer=(right?1:0)-(left?1:0);
    player.vx+=(steer*900-player.vx*5.5)*dt;
    player.x+=player.vx*dt;
    player.x=Math.max(ROAD.left+player.w*.58,Math.min(ROAD.right-player.w*.58,player.x));
    player.invuln=Math.max(0,player.invuln-dt);
    distance+=speed*dt/14;
    score=Math.floor(distance)+nearMisses*250;
    roadOffset=(roadOffset+speed*dt)%104;
    spawnTimer-=dt;
    const spawnEvery=Math.max(.38,1.15-distance/850);
    if(spawnTimer<=0){spawnTraffic();spawnTimer=spawnEvery*(.75+Math.random()*.55);}
    traffic.forEach(car=>{
      car.y+=(speed+car.speed)*dt;
      const dx=Math.abs(car.x-player.x),dy=Math.abs(car.y-player.y);
      const collision=dx<(car.w+player.w)*.42 && dy<(car.h+player.h)*.43;
      if(collision){addParticles(player.x,player.y,45,"#ff3da6",1.5);finishGame();}
      if(!car.nearChecked && car.y>player.y-35 && car.y<player.y+35 && dx<62 && dx>35){car.nearChecked=true;nearMisses++;score+=250;toastTimer=1.05;ui.toast.classList.remove("hidden");ui.toast.textContent="NEAR MISS  +250";tone(760,.11,"triangle",.15,300);addParticles(player.x+(car.x>player.x?25:-25),player.y,9,"#42f5e9",.5);}
      if(car.y>H+100)car.remove=true;
    });
    traffic=traffic.filter(c=>!c.remove);
    particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(.08,dt);p.vy*=Math.pow(.08,dt);p.life-=dt;});
    particles=particles.filter(p=>p.life>0);
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.add("hidden");}
    shake=Math.max(0,shake-35*dt);flash=Math.max(0,flash-2.8*dt);
    ui.distance.innerHTML=`${String(Math.floor(distance)).padStart(4,"0")}<span>m</span>`;
    ui.speed.textContent=String(Math.round(speed*.52));
    [...$("speedBars").children].forEach((bar,i)=>bar.classList.toggle("active",i<Math.round(speed/500*12)));
    engineHum();
  }
  function render(dt){
    ctx.save();
    if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);
    drawRoad(dt);
    // Speed streaks near the sides at high speed
    if(speed>370){ctx.globalAlpha=Math.min(.35,(speed-370)/500);ctx.strokeStyle="#42f5e9";ctx.lineWidth=1;for(let i=0;i<18;i++){const x=i%2?ROAD.left-20-Math.random()*80:ROAD.right+20+Math.random()*80,y=Math.random()*H;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+12+speed*.025);ctx.stroke();}ctx.globalAlpha=1;}
    traffic.forEach(car=>drawCar(ctx,car.x,car.y,car.w,car.h,car.color,false));
    particles.forEach(p=>{ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=8;ctx.fillRect(p.x,p.y,p.size,p.size);});ctx.globalAlpha=1;ctx.shadowBlur=0;
    if(state!=="over" || player.invuln>0)drawCar(ctx,player.x,player.y,player.w,player.h,player.color,true);
    // Headlight beam
    if(state==="playing"){const beam=ctx.createLinearGradient(player.x,player.y-30,player.x,player.y-240);beam.addColorStop(0,"#42f5e91c");beam.addColorStop(1,"#42f5e900");ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(player.x-18,player.y-30);ctx.lineTo(player.x-110,player.y-240);ctx.lineTo(player.x+110,player.y-240);ctx.lineTo(player.x+18,player.y-30);ctx.fill();}
    if(flash>0){ctx.globalAlpha=flash*.35;ctx.fillStyle="#ff3da6";ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;}
    ctx.restore();
    // Vignette
    const v=ctx.createRadialGradient(W/2,H/2,120,W/2,H/2,520);v.addColorStop(.55,"#00000000");v.addColorStop(1,"#03040b88");ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
  }
  function frame(now){
    const dt=Math.min(.033,(now-lastTime)/1000||0);lastTime=now;
    update(dt);render(dt);requestAnimationFrame(frame);
  }
  function keyDown(e){
    const key=e.key;
    if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(key))e.preventDefault();
    keys.add(key);
    if((key==="p"||key==="P"||key==="Escape")&&(state==="playing"||state==="paused"))pauseGame();
    if((key==="Enter"||key===" ")&&state==="menu")startGame();
    if(key==="Enter"&&state==="over")startGame();
  }
  function keyUp(e){keys.delete(e.key);}
  function bindHold(id,prop){
    const el=$(id);if(!el)return;
    const on=ev=>{ev.preventDefault();touch[prop]=true;el.classList.add("pressed");};
    const off=ev=>{ev.preventDefault();touch[prop]=false;el.classList.remove("pressed");};
    el.addEventListener("pointerdown",on);["pointerup","pointercancel","pointerleave"].forEach(type=>el.addEventListener(type,off));
  }

  $("playBtn").addEventListener("click",startGame);
  $("retryBtn").addEventListener("click",startGame);
  $("restartPauseBtn").addEventListener("click",startGame);
  $("resumeBtn").addEventListener("click",pauseGame);
  $("soundBtn").addEventListener("click",()=>{
    soundOn=!soundOn;$("soundLabel").textContent=soundOn?"SOUND ON":"SOUND OFF";$("soundBtn").firstChild.textContent=soundOn?"♫ ":"♪ ";
    if(soundOn){initAudio();tone(620,.08,"triangle");}else if(masterGain)masterGain.gain.setTargetAtTime(0,audioCtx.currentTime,.05);
    if(soundOn&&masterGain)masterGain.gain.setTargetAtTime(.15,audioCtx.currentTime,.1);
  });
  const dialog=$("howDialog");
  $("howBtn").addEventListener("click",()=>dialog.showModal());
  $("closeHow").addEventListener("click",()=>dialog.close());
  $("gotItBtn").addEventListener("click",()=>dialog.close());
  window.addEventListener("keydown",keyDown,{passive:false});window.addEventListener("keyup",keyUp);
  window.addEventListener("blur",()=>{keys.clear();Object.keys(touch).forEach(k=>touch[k]=false);if(state==="playing")pauseGame();});
  // Small touch control pad appears only on touch-capable screens.
  const touchPad=document.createElement("div");touchPad.className="touch-controls";touchPad.innerHTML='<button id="touchLeft" aria-label="Steer left">◀</button><button id="touchRight" aria-label="Steer right">▶</button><div class="touch-spacer"></div><button id="touchBrake" aria-label="Brake">BRAKE</button><button id="touchGas" aria-label="Accelerate">GO ▲</button>';
  document.querySelector(".canvas-wrap").appendChild(touchPad);
  bindHold("touchLeft","left");bindHold("touchRight","right");bindHold("touchGas","gas");bindHold("touchBrake","brake");
  requestAnimationFrame(frame);
})();