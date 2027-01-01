"use client";
import {useEffect,useRef,useState} from "react";
type Props={mode:"paper"|"testnet";name:string;market:string;net:number;basis:number;closed:number;asOf:number;note?:string};
const signed=(n:number,d=2)=>{const rounded=Number(n.toFixed(d));return (rounded>0?"+":rounded<0?"−":"")+Math.abs(rounded).toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});};
export default function PnlCard(p:Props){
 const [open,setOpen]=useState(false),[hide,setHide]=useState(false),[showName,setShowName]=useState(false),[file,setFile]=useState<File|null>(null),[error,setError]=useState("");
 const ref=useRef<HTMLCanvasElement>(null);
 const valid=[p.net,p.basis,p.asOf,p.closed].every(Number.isFinite)&&p.basis>0&&p.asOf>0&&p.closed>0;
 const {mode,name,market,net,basis,closed,asOf,note}=p;
 useEffect(()=>{
  if(!open||!valid||!ref.current)return;
  const canvas=ref.current,ctx=canvas.getContext("2d");if(!ctx)return;
  setFile(null);setError("");let active=true;
  const w=1200,h=680;canvas.width=w;canvas.height=h;
  const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,"#10171d");g.addColorStop(1,"#080b0f");ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="#16242c";ctx.lineWidth=1;for(let x=0;x<w;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}for(let y=0;y<h;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  ctx.fillStyle="#0d1318";ctx.fillRect(35,35,w-70,h-70);ctx.strokeStyle="#293640";ctx.lineWidth=2;ctx.strokeRect(35,35,w-70,h-70);
  ctx.fillStyle="#67e8f9";ctx.fillRect(35,35,7,130);
  const write=(msg:string,x:number,y:number,size:number,color:string,bold=false,max=1080)=>{ctx.font=(bold?"700 ":"400 ")+size+"px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";ctx.fillStyle=color;ctx.fillText(msg,x,y,max);};
  write("I N F O C H A I N",72,100,29,"#f1f5f9",true);
  ctx.textAlign="right";write(mode==="paper"?"PAPER / SIMULATION":"ARBITRUM SEPOLIA / TESTNET",1128,100,23,"#67e8f9");ctx.textAlign="left";
  ctx.strokeStyle="#283840";ctx.beginPath();ctx.moveTo(72,134);ctx.lineTo(1128,134);ctx.stroke();
  write(showName?name.slice(0,48):"AGENT PERFORMANCE",72,191,27,"#eef2f6",true);
  write(market,72,232,24,"#9baab6");
  write(mode==="paper"?"REALIZED SIMULATED PNL":"VERIFIED COLLATERAL PNL",72,306,25,"#a4b4bf");
  const color=net>0?"#35d9a1":net<0?"#fb7185":"#e4e9ef";
  const main=hide?signed(net/basis*100)+"%":signed(net)+(mode==="paper"?" USD":" USDC.SG");
  write(main,72,425,93,color,true);
  write(hide?(mode==="paper"?"% OF START BALANCE":"% OF DEPOSITED COLLATERAL"):signed(net/basis*100)+"%  /  "+(mode==="paper"?"START BALANCE":"TOTAL DEPOSITED COLLATERAL"),76,477,26,"#b7c8d2");
  ctx.strokeStyle="#283840";ctx.beginPath();ctx.moveTo(72,520);ctx.lineTo(1128,520);ctx.stroke();
  write(closed+" CLOSED "+(closed===1?"POSITION":"POSITIONS"),72,566,24,"#e1e9ed",true);
  ctx.textAlign="right";write(new Date(asOf).toISOString().slice(0,10)+" UTC",1128,566,23,"#a4b4bf");ctx.textAlign="left";
  write(note??(mode==="paper"?"Virtual funds · modeled costs · not actual returns":"Testnet only · excludes ETH gas, execution fees & external rebates"),72,611,20,"#91a7b3");
  canvas.toBlob(blob=>{if(active&&blob)setFile(new File([blob],"infochain-"+mode+"-pnl.png",{type:"image/png"}));}, "image/png");
  return()=>{active=false;};
 },[open,hide,showName,valid,mode,name,market,net,basis,closed,asOf,note]);
 if(!valid)return null;
 function download(){
  if(!file)return;const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 async function share(){
  if(!file)return;
  try{if(navigator.share&&navigator.canShare?.({files:[file]}))await navigator.share({files:[file],title:"InfoChain PnL"});else download();}
  catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setError("Share unavailable. Download PNG instead.");}
 }
 return <div className="space-y-2"><button className="border border-cyan-900 bg-cyan-950/25 rounded px-2.5 py-1.5 text-[10px] font-bold text-cyan-200 hover:border-cyan-500" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"CLOSE CARD":"↗ SHARE PNL"}</button>
 {open&&<div className="border border-zinc-800 bg-[#090d12] rounded p-2 space-y-2 max-w-xl">
  <canvas ref={ref} className="w-full rounded" role="img" aria-label={mode==="paper"?"Simulated realized PnL card":"Testnet verified collateral PnL card"}/>
  <div className="flex flex-wrap gap-3 text-[10px] text-zinc-300"><label className="flex items-center gap-1"><input type="checkbox" checked={hide} onChange={e=>{setFile(null);setHide(e.target.checked);}}/>Hide amount</label><label className="flex items-center gap-1"><input type="checkbox" checked={showName} onChange={e=>{setFile(null);setShowName(e.target.checked);}}/>Show strategy name</label></div>
  <div className="flex gap-2"><button disabled={!file} onClick={share} className="flex-1 border border-cyan-700 rounded py-2 text-[10px] font-bold text-cyan-200 disabled:opacity-40">SHARE</button><button disabled={!file} onClick={download} className="flex-1 border border-zinc-700 rounded py-2 text-[10px] text-white disabled:opacity-40">DOWNLOAD PNG</button></div>
  {error&&<p role="alert" className="text-red-300 text-xs">{error}</p>}
 </div>}</div>;
}
