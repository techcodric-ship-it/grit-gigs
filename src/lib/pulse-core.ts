import crypto from "node:crypto";

export function computeGritScore(x:{approved:number;rejected:number;posts:number;comments:number;likes:number;votes:number}):{score:number;breakdown:Record<string,number>}{
  const breakdown={base:300,missions:Math.min(320,x.approved*40),posts:Math.min(60,x.posts*5),comments:Math.min(40,x.comments*2),likes:Math.min(90,x.likes*3),votes:Math.max(-40,Math.min(90,x.votes*2)),rejections:-Math.min(120,x.rejected*15)};
  const score=Math.max(300,Math.min(900,Object.values(breakdown).reduce((a,b)=>a+b,0)));
  return {score,breakdown};
}
export function verifyRazorpaySignature(orderId:string,paymentId:string,signature:string,secret:string):boolean{
  if(!orderId||!paymentId||!signature||!secret)return false;
  const expected=crypto.createHmac("sha256",secret).update(`${orderId}|${paymentId}`).digest("hex");
  return expected.length===signature.length&&crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(signature));
}
