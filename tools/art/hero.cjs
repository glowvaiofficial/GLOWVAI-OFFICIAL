const sharp=require(process.argv[2]+'/node_modules/sharp');const D=process.argv[3],O=process.argv[2]+'/public/art/';
(async()=>{const c=()=>sharp(D+'/cut.png');
const w=(p,f,q=78)=>p.webp({quality:q,alphaQuality:75,effort:6}).toFile(O+f).then(i=>console.log(f,i.width,i.height,Math.round(i.size/1024)));
await w(c().extract({left:1330,top:0,width:1390,height:1536}).resize(1200),'hero.webp');
// closing art: flowers and wash, soft on the left edge
const W=760,H=1300;const fade=Buffer.from(`<svg width="${W}" height="${H}"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`);
await w(sharp(await c().extract({left:1960,top:200,width:W,height:H}).composite([{input:fade,blend:'dest-in'}]).png().toBuffer()),'flowers.webp');
// paper grain, tiled
const n=240,b=Buffer.alloc(n*n*4);let s=9;const r=()=>(s=s*16807%2147483647)/2147483647;for(let i=0;i<n*n;i++){b[i*4]=11;b[i*4+1]=21;b[i*4+2]=48;b[i*4+3]=Math.round(r()*r()*13)}
await w(sharp(b,{raw:{width:n,height:n,channels:4}}).blur(0.5),'grain.webp',60);
})()
