const sharp=require(process.argv[2]+'/node_modules/sharp');const D=process.argv[3];
(async()=>{const W=760,H=1300;const {data}=await sharp(D+'/cut.png').ensureAlpha().extract({left:1960,top:200,width:W,height:H}).raw().toBuffer({resolveWithObject:true});
// paint edges like water leaves them: a wandering line, a little darker right at the edge
let s=7;const r=()=>(s=s*16807%2147483647)/2147483647;const wave=(n)=>{const k=Array.from({length:7},(_,i)=>[(i+1)*(1.3+r())/n*6.28,r()*6.28,1/(i*0.8+1)]);return t=>k.reduce((a,[f,p,m])=>a+Math.sin(t*f+p)*m,0)};
const L=wave(H),T=wave(W),f1=wave(520),f2=wave(430);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const dl=x-(95+L(y)*30+f1(y)*7),dt=y-(75+T(x)*24+f2(x)*7);const d=Math.min(dl,dt),i=(y*W+x)*4;const a=Math.max(0,Math.min(1,d/11));const rim=d>0&&d<26?1-d/26:0;data[i+3]=Math.min(255,data[i+3]*a*(1+rim*0.25));}
const i=await sharp(data,{raw:{width:W,height:H,channels:4}}).webp({quality:78,alphaQuality:75,effort:6}).toFile(process.argv[2]+'/public/art/flowers.webp');console.log(i.width,i.height,i.size)
// the border tile: whole spires only, so it joins with itself
sharp.cache(false);const b=await sharp(process.argv[2]+'/public/art/border.webp').metadata();console.log(b.width);
if(b.width===1600){const buf=await sharp(process.argv[2]+'/public/art/border.webp').extract({left:20,top:0,width:1560,height:64}).webp({quality:82,alphaQuality:82,effort:6}).toBuffer();require('fs').writeFileSync(process.argv[2]+'/public/art/border.webp',buf)}
})()
