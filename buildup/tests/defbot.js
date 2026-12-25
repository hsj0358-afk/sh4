/* 뺏긴 뒤 수비의 검증용 가상 선수와 장면 (게임에는 들어가지 않는다)
 * good: 공과 골문 사이(동료가 막으면 화면의 안내 고리)로 들어가, 다가오면 같은 빠르기로 물러나고, 닿을 때만 발을 뻗는다
 * watch: 가만히 서서 공만 본다 · chase: 공으로 전속력으로 달려가 멀리서 발을 뻗는다
 * 셋 다 사람처럼 0.22초 늦은 공을 보고 움직인다. */
'use strict';
const BU = require('./load.js'), { dist, yawTo, wrap, hyp } = BU, T = BU.T, G = BU.TR.GOAL;
const LAG=0.22;
/* 사람처럼 늦게 본다: 0.22초 전의 공 */
function seen(W){const H=W._h=W._h||[];H.push({t:W.t,x:W.ball.x,z:W.ball.z,vx:W.ball.vx,vz:W.ball.vz});while(H.length>1&&H[1].t<=W.t-LAG)H.shift();return H[0];}
const reach=(W,b,f)=>{const u=W.user,R=BU.TR.REACH,s=BU.FOOT[f].side;return hyp(u.x+Math.cos(u.yaw)*R.fwd-Math.sin(u.yaw)*s*R.side-b.x,u.z+Math.sin(u.yaw)*R.fwd+Math.cos(u.yaw)*s*R.side-b.z)<R.r-0.08;};
const styles={
 good(W,inp){const D=W.def,u=W.user,b=seen(W),t=W.t-D.t0;inp.look=yawTo(u,b);inp.mv={x:0,z:0};inp.run=false;inp.turn=0;if(t<0.45)return;
  const g=dist(b,G),ux=(G.x-b.x)/g,uz=(G.z-b.z)/g,near=W.usList.filter(p=>p.g!=='GK'&&!p.user).every(p=>dist(p,b)>dist(u,b)-0.5),db=dist(u,b),vb=hyp(b.vx,b.vz);
  /* 멀면 좁히고, 상대가 다가오면 같은 빠르기로 물러난다(2m). 상대가 느려지면 1.3m 까지 붙는다 */
  const m=near?(vb>3?2.1:1.25):Math.min(11,Math.max(5,g*.4)),S=D.spot,P=near||!S?{x:b.x+ux*m+b.vx*0.3,z:b.z+uz*m+b.vz*0.3}:S,ex=P.x-u.x,ez=P.z-u.z,d=hyp(ex,ez);
  let vx=ex*2.2+b.vx*0.85,vz=ez*2.2+b.vz*0.85;const v=hyp(vx,vz);inp.run=d>2.6&&v>4;const top=inp.run?7:4.6;if(v>0.25){const q=Math.min(1,v/top);inp.mv={x:vx/v*q,z:vz/v*q};}
  if(!inp.run){const y=yawTo(u,b),s=Math.sign(wrap(yawTo(u,G)-y))||1,w=wrap(y+s*(near&&db<1.9?0.25:0.65)-u.yaw);inp.turn=Math.abs(w)>.1?Math.sign(w):0;}
  for(const f of ['L','R'])if(vb<4.2&&reach(W,b,f))inp.tackle=f;},
 watch(W,inp){inp.mv={x:0,z:0};inp.run=false;inp.turn=0;inp.look=yawTo(W.user,W.ball);},
 chase(W,inp){const D=W.def,u=W.user,b=seen(W);inp.look=yawTo(u,b);inp.turn=0;inp.mv={x:0,z:0};if(W.t-D.t0<0.45)return;const d=dist(u,b);inp.mv={x:(b.x-u.x)/d,z:(b.z-u.z)/d};inp.run=true;if(d<2.3)inp.tackle=wrap(yawTo(u,b)-u.yaw)<0?'L':'R';}
};

/* 장면을 직접 만든다. A: 내가 골문 쪽 4~8m 앞에서 맞선다. B: 동료 센터백이 가깝고 나는 12m 안팎 떨어져 있다 */
function scene(kind,s,press){const W=BU.create({form:T.FORMS[s%3],oppForm:T.FORMS[(s/3|0)%3],side:s%2?'LCB':'RCB',press,seed:s*977+13,def:true}),inp=BU.emptyInput();W.script=null;
 for(let i=0;i<40;i++){inp.look=yawTo(W.user,W.ball);W.script={at:1e9,dead:1e9};BU.step(W,1/60,inp);}W.script=null;
 const u=W.user,r=W.rng,at=kind==='A'?u:W.usList.find(p=>p.g==='CB'&&!p.user),d=r.range(4,8),a=r.range(-0.7,0.7),x=Math.max(-36,at.x)+Math.cos(a)*d,z=at.z+Math.sin(a)*d;at.x=Math.max(-36,at.x);
 const q=W.oppList.filter(o=>o.g!=='GK').sort((m,n)=>hyp(m.x-x,m.z-z)-hyp(n.x-x,n.z-z))[0];q.x=x;q.z=z;q.vx=q.vz=0;q.yaw=Math.PI;W.ball.x=x-0.5;W.ball.z=z;W.ball.y=0;W.ball.owner=-1;W.pass=null;W.kick=null;W.ctrl=null;
 W.result={kind:'turnover',t:W.t,by:q.i,x,z,behind:0,on:-1};BU.TR.start(W,q.i);return [W,inp];}
module.exports = { styles, scene };
