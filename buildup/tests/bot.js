/* 검증용 가상 플레이어 (게임에는 들어가지 않는다)
 * GOOD: 몸을 앞으로 반쯤 열고, 온 쪽의 반대 발로 받아, 각도에 맞는 발로 찬다
 * POOR: 공이 온 쪽을 정면으로 보고, 언제나 오른발로 받고 오른발로만 찬다 */
'use strict';
const BU=require('./load.js');const {wrap,yawTo,hyp,dist}=BU;
const GOOD={delay:0.5},POOR={closed:true,trap:'R',foot:'R',delay:0.5,notouch:true,naive:true};
module.exports=function bot(st){const style=Object.assign({},st);
  return (W,inp)=>{
    const p=W.user,b=W.ball; inp.kick=null; inp.turn=0; inp.align=false; inp.mv={x:0,z:0};
    if(b.owner===p.i){
      if(W.kick) return;
      const held=W.t-W.ctrl.t0, near=BU.pressInfo(W,p).d;
      if(held<(style.delay||0.35)) return;
      if((style.tick=(style.tick||0)+1)%6) return;
      let best=null,bs=-9;
      for(const o of BU.optionsNow(W,b,true).slice(0,9)){
        if(o.kind==='long'&&(o.p<0.72||style.nolong)) continue;
        const phi=wrap(yawTo(b,W.P[o.rec])-p.yaw);
        for(const [f,kd] of o.kind==='long'?[['R','long']]:style.foot==='R'?[['R','short']]:o.D<20?[['R','short'],['L','short'],['R','out']]:[['R','short'],['L','short']]){
          const pl=BU.kickPlan(f,kd,phi,{ballFoot:W.ctrl.foot,pressDist:near});
          let s=o.score;
          if(!style.naive&&o.kind==='short'){const q=BU.T.passOption(W,b,W.P[o.rec],'short',pl.vmax,{pace:pl.pace,react:0.24-Math.max(0,pl.wind-0.24)});s=BU.T.optionScore(q,b.x)-(1-q.p)*0.5-(pl.sigma-1)*0.03-pl.wind*(near<5?0.35:0.1);}
          else if(style.naive) s-= f==='L'?0.001:0;
          if(s>bs){bs=s;best={foot:f,kind:kd,target:o.rec,point:{x:0,z:0},firm:style.foot!=='R'&&kd!=='long'&&o.p<0.8?1:0};}
        }
      }
      if(best&&(bs>0.33||near<4.5||held>1.6)) inp.kick=best;
      else if(!style.closed){inp.mv={x:0.5,z:0};}
    } else {
      const src=yawTo(p,b), open=style.closed?src:src+wrap(0-src)*0.55;
      inp.look=Math.sin(W.t*4)>0.3?open*0.4:src;
      const d=wrap(open-p.yaw); inp.turn=Math.abs(d)>0.06?Math.sign(d):0;
      const rel=wrap(src-p.yaw);
      inp.trap=style.trap||(rel<0?'R':'L');
      if(W.pass&&W.pass.to===p.i&&W.pass.meet){const m=W.pass.meet,dd=dist(p,m);if(dd>0.3)inp.mv={x:(m.x-p.x)/dd,z:(m.z-p.z)/dd};
        if(dist(p,b)<Math.max(1.3,hyp(b.vx,b.vz)*0.14)){const pi=BU.pressInfo(W,p);const ty=wrap(open*0.35+(pi.d<7?wrap(pi.ang+Math.PI)*0.3:0));inp.mv=style.notouch?{x:0,z:0}:{x:Math.cos(ty),z:Math.sin(ty)};}}
      else{const base=BU.T.attackBase(W,p),dd=dist(p,base);if(dd>2)inp.mv={x:(base.x-p.x)/dd,z:(base.z-p.z)/dd};}
    }
  };
};

module.exports.GOOD=GOOD;module.exports.POOR=POOR;
