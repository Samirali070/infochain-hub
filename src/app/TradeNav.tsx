import {useEffect,useId,useRef,useState} from "react";

/** Disclosure navigation, not a native select or a modal menu. */
export default function TradeNav({active,onChange}:{active:string;onChange:(tab:"hub"|"paper")=>void}){
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
  const id=useId();
  useEffect(()=>{
    if(!open)return;
    const dismiss=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",dismiss);
    return()=>document.removeEventListener("pointerdown",dismiss);
  },[open]);
  const selected=active==="hub"||active==="paper";
  return <div ref={root} className="relative shrink-0" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} onKeyDown={e=>{if(e.key==="Escape"&&open){e.preventDefault();setOpen(false);toggle.current?.focus();}}}>
    <button ref={toggle} type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)} className={`flex items-center gap-2 px-3 py-2 text-[11px] tracking-wide border-b-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${selected?"text-cyan-200 border-cyan-400":"text-zinc-400 border-transparent hover:text-white"}`}>
      {active==="paper"?"PAPER TRADING":"TRADE"}<span aria-hidden className={`w-1.5 h-1.5 border-r border-b border-current transition-transform motion-reduce:transition-none ${open?"rotate-[225deg]":"rotate-45 -translate-y-0.5"}`}/>
    </button>
    <div id={id} hidden={!open} className="trade-nav-popover absolute left-0 top-full mt-2 z-50 w-48 rounded-lg border border-zinc-700/80 bg-[#10141b] p-1.5 shadow-xl shadow-black/50">
      {([{id:"hub",label:"Trade",icon:"▥"},{id:"paper",label:"Paper Trading",icon:"↗"}] as const).map(item=><button key={item.id} type="button" aria-current={active===item.id?"page":undefined} onClick={()=>{onChange(item.id);setOpen(false);toggle.current?.focus();}} className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${active===item.id?"bg-cyan-950/50 text-cyan-200":"text-zinc-300 hover:bg-white/5 hover:text-white"}`}><span aria-hidden className="w-4 text-center text-base">{item.icon}</span><span className="flex-1">{item.label}</span>{active===item.id&&<span aria-hidden className="text-cyan-300">✓</span>}</button>)}
    </div>
  </div>;
}
