export const QR=(()=>{
 const ECC=[0,10,16,26,18,24,16,18,22,22],BLK=[0,1,1,1,2,2,4,4,4,5];
 const mul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);z^=((y>>>i)&1)*x}return z&255};
 const div=d=>{const r=new Array(d).fill(0);r[d-1]=1;let root=1;for(let i=0;i<d;i++){for(let j=0;j<d;j++){r[j]=mul(r[j],root);if(j+1<d)r[j]^=r[j+1]}root=mul(root,2)}return r};
 const rem=(data,dv)=>{const r=dv.map(()=>0);for(const b of data){const f=b^r.shift();r.push(0);dv.forEach((c,i)=>(r[i]^=mul(c,f)))}return r};
 const raw=v=>{let r=(16*v+128)*v+64;if(v>=2){const n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r};
 const dataCw=v=>Math.floor(raw(v)/8)-ECC[v]*BLK[v];
 const align=v=>{if(v===1)return[];const n=Math.floor(v/7)+2,step=Math.ceil((v*4+4)/(n*2-2))*2,r=[6];for(let p=v*4+10;r.length<n;p-=step)r.splice(1,0,p);return r};
 return function encode(text){
  const bytes=[...new TextEncoder().encode(text)];
  let v=1;while(v<=9&&4+8+bytes.length*8>dataCw(v)*8)v++;
  if(v>9)throw new Error("too long");
  const bits=[];const put=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(bytes.length,8);bytes.forEach(b=>put(b,8));
  const cap=dataCw(v)*8;put(0,Math.min(4,cap-bits.length));put(0,(8-(bits.length%8))%8);
  for(let p=0xec;bits.length<cap;p^=0xec^0x11)put(p,8);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(parseInt(bits.slice(i,i+8).join(""),2));
  const nb=BLK[v],el=ECC[v],rc=Math.floor(raw(v)/8),ns=nb-(rc%nb),sl=Math.floor(rc/nb),dv=div(el),blocks=[];
  for(let i=0,k=0;i<nb;i++){const d=data.slice(k,k+sl-el+(i<ns?0:1));k+=d.length;const e=rem(d,dv);if(i<ns)d.push(0);blocks.push(d.concat(e))}
  const cw=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==sl-el||j>=ns)cw.push(b[i])});
  const N=v*4+17,M=Array.from({length:N},()=>new Array(N).fill(false)),F=Array.from({length:N},()=>new Array(N).fill(false));
  const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true};
  for(let i=0;i<N;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy,d=Math.max(Math.abs(dx),Math.abs(dy));if(x>=0&&x<N&&y>=0&&y<N)set(x,y,d!==2&&d!==4)}};
  finder(3,3);finder(N-4,3);finder(3,N-4);
  const ap=align(v),na=ap.length;
  for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ap[i]+dx,ap[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
  const fmt=mask=>{const d=(0<<3)|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=((d<<10)|r)^0x5412,g=i=>((b>>>i)&1)===1;
   for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
   for(let i=0;i<8;i++)set(N-1-i,8,g(i));for(let i=8;i<15;i++)set(8,N-15+i,g(i));set(8,N-8,true)};
  fmt(0);
  if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1f25);const b=(v<<12)|r;for(let i=0;i<18;i++){const bt=((b>>>i)&1)===1,a=N-11+(i%3),c=Math.floor(i/3);set(a,c,bt);set(c,a,bt)}}
  let i=0;
  for(let right=N-1;right>=1;right-=2){if(right===6)right=5;for(let vt=0;vt<N;vt++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?N-1-vt:vt;if(!F[y][x]&&i<cw.length*8){M[y][x]=((cw[i>>>3]>>>(7-(i&7)))&1)===1;i++}}}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(!F[y][x]&&x%3===0)M[y][x]=!M[y][x];
  fmt(2);return M;
 };
})();
export function qrSvg(text,color="#14202B"){
 let M;try{M=QR(text)}catch(e){return ""}
 const n=M.length,q=4;let d="";
 M.forEach((row,y)=>row.forEach((on,x)=>{if(on)d+=`M${x+q} ${y+q}h1v1h-1z`}));
 return `<svg viewBox="0 0 ${n+q*2} ${n+q*2}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}
export function qrPngMatrix(text, scale=16, quiet=4) {
  const M = QR(text);
  const size = (M.length + quiet * 2) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return { matrix: M, canvas, ctx: canvas.getContext("2d"), scale, quiet, size };
}
export function downloadQrPng(text, name="menu-qr.png", color="#14202B") {
  const { matrix, canvas, ctx, scale, quiet, size } = qrPngMatrix(text);
  ctx.fillStyle="#fff"; ctx.fillRect(0,0,size,size); ctx.fillStyle=color;
  matrix.forEach((row,y)=>row.forEach((on,x)=>on&&ctx.fillRect((x+quiet)*scale,(y+quiet)*scale,scale,scale)));
  // Blob URLs reliably trigger <a download> in Chromium (data: navigation downloads can be suppressed).
  const dataUrl=canvas.toDataURL("image/png");
  const bytes=Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",")+1)),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:"image/png"}));
  const a=document.createElement("a"); a.download=name; a.href=url;
  document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},1000);
}
