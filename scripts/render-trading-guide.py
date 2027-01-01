"""Rebuild the silent, illustrative onboarding video (Pillow + ffmpeg).
No market feeds, wallet connection, model calls, or order submission.
All prices/controls in the animation are examples, not recommendations.
"""
from pathlib import Path
import math
import random
import subprocess
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "guide"
OUT.mkdir(parents=True, exist_ok=True)
W, H, FPS = 1280, 720, 15
BG, PANEL, EDGE, WHITE, MUTED, CYAN, GREEN, RED, AMBER = (
    "#0a0e14", "#10161e", "#303a45", "#eff3f6", "#a6b0bd",
    "#80dfeb", "#76dcbb", "#e88388", "#f0bf80",
)
SANS = "/usr/share/fonts/truetype/artifacts/inter/Inter_400Regular.ttf"
BOLD = "/usr/share/fonts/truetype/artifacts/inter/Inter_700Bold.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FALLBACK = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
fonts = {}
def font(size, kind="normal"):
    key = size, kind
    if key not in fonts:
        p = {"normal": SANS, "bold": BOLD, "mono": MONO}[kind]
        fonts[key] = ImageFont.truetype(p if Path(p).exists() else FALLBACK, size)
    return fonts[key]

SCENES = [
    (7, "Your first\ntestnet trade.", "Start in the InfoChain terminal.", "Launch app to open Trade. No real funds are used in this demonstration."),
    (9, "Connect\nyour wallet.", "Select Arbitrum Sepolia.", "Connect your wallet, switch to Arbitrum Sepolia and use test tokens only."),
    (11, "Set up\nan order.", "Market, side, type and size.", "Choose a market, long or short, market or limit. Enter margin, leverage and applicable price levels."),
    (11, "Review\nbefore signing.", "Check the risk and request.", "Review size, fees, liquidation estimate and guardrails. Confirm only the intended testnet transaction in your wallet."),
    (10, "Track\nthe outcome.", "A request is not a fill.", "Check Positions, Open Orders and Trade History. Verify execution and stop coverage; manage positions in the terminal."),
    (11, "Test your\nstrategy first.", "AI Studio → Paper Trading.", "Compile and evaluate rules, then save them. Optional Paper Trading uses virtual funds. Preview owner pilot only; no automatic wallet orders."),
]
DURATION = sum(scene[0] for scene in SCENES)
def rr(d, box, fill, outline=None, radius=12, width=1):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)
def tx(d, x, y, text, size=20, color=WHITE, kind="normal", anchor=None):
    f = font(size, kind)
    d.text((x, y), text, fill=color, font=f, anchor=anchor)
def multiline(d, x, y, text, size, color=WHITE, kind="normal", spacing=8):
    d.multiline_text((x,y), text, font=font(size,kind), fill=color, spacing=spacing)
def wrap(d, x, y, text, width, size=23, color=MUTED, leading=7, kind="normal"):
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if d.textlength(trial, font=font(size,kind)) > width and line:
            lines.append(line); line = word
        else: line = trial
    if line: lines.append(line)
    multiline(d,x,y,"\n".join(lines),size,color,kind,leading)
def pill(d, x, y, w, text, active=False, tone=CYAN):
    rr(d, (x,y,x+w,y+33), "#1c3038" if active else "#151b23", "#385563" if active else EDGE, 10)
    tx(d,x+w/2,y+16,text,14,tone if active else MUTED,"mono","mm")
def button(d,x,y,w,text,active=False,tone=CYAN):
    rr(d,(x,y,x+w,y+46),"#17333a" if active else "#151b23","#45616c" if active else EDGE,7)
    tx(d,x+w/2,y+23,text,15,tone if active else MUTED,"mono","mm")
def shell(d, active="Trade", wallet="Connect wallet"):
    rr(d,(520,114,1242,590),PANEL,EDGE,17,2)
    rr(d,(535,129,1227,175),"#0d1219","#303943",22)
    tx(d,552,152,"INFOCHAIN.",16,WHITE,"mono","lm")
    for x,w,label in [(686,91,"Trade"),(783,101,"AI Studio"),(890,81,"Agents")]:
        pill(d,x,135,w,label,label==active)
    rr(d,(1010,135,1214,169),"#101a23", "#465763",17)
    tx(d,1112,152,wallet,15,CYAN,"normal","mm")
def chart(d,x,y,w,h):
    rr(d,(x,y,x+w,y+h),"#0b1118",EDGE,8)
    tx(d,x+14,y+14,"BTC/USD",17,WHITE,"bold")
    tx(d,x+14,y+40,"ILLUSTRATIVE CHART",11,MUTED,"mono")
    for p in range(1,5):
        yy=y+62+(h-82)*p/5
        d.line((x+12,yy,x+w-12,yy),fill="#202b35",width=1)
    rng=random.Random(44)
    v=0.46
    for i in range(34):
        a=v
        v=max(.13,min(.85,v+rng.uniform(-.11,.12)+.004))
        px=x+17+i*(w-35)/34
        top=y+64+(h-92)*(1-max(a,v))
        bottom=y+64+(h-92)*(1-min(a,v))
        color=GREEN if v>=a else RED
        d.line((px,top-5,px,bottom+5),fill=color,width=1)
        d.rectangle((px-2,top,px+2,max(bottom,top+3)),fill=color)
    tx(d,x+14,y+h-18,"Example data · not a quote",11,MUTED,"mono")
def ticket(d, fill=False, review=False):
    x,y,w=879,187,344
    rr(d,(x,y,x+w,574),"#0d131b",EDGE,8)
    tx(d,x+15,y+10,"INFOCHAIN TRADE / GMX TESTNET",13,WHITE,"mono")
    for i,label in enumerate(["BTC/USD","ETH/USD","LINK/USD"]):
        pill(d,x+12+108*i,y+37,103,label,i==0)
    button(d,x+12,y+80,158,"LONG",True,GREEN); button(d,x+174,y+80,158,"SHORT")
    pill(d,x+12,y+138,158,"MARKET",True); pill(d,x+174,y+138,158,"LIMIT")
    tx(d,x+14,y+183,"MARGIN (USDC.SG)",13,MUTED,"mono")
    rr(d,(x+12,y+207,x+332,y+245),"#080c12",EDGE,5)
    tx(d,x+25,y+226,"5" if fill else "Enter amount",17,WHITE if fill else MUTED,"mono","lm")
    tx(d,x+14,y+255,"LEVERAGE",13,MUTED,"mono"); tx(d,x+329,y+255,"2x" if fill else "1x",15,CYAN,"mono","ra")
    d.line((x+18,y+286,x+326,y+286),fill="#344653",width=4)
    d.line((x+18,y+286,x+82 if fill else x+22,y+286),fill=CYAN,width=4)
    p=x+82 if fill else x+22
    d.ellipse((p-6,y+280,p+6,y+292),fill=CYAN)
    tx(d,x+14,y+305,"SL / TP (optional)",13,MUTED,"mono")
    for i,label in enumerate(["Stop loss","Take profit"]):
        xx=x+12+162*i
        rr(d,(xx,y+325,xx+158,y+358),"#080c12",EDGE,5)
        tx(d,xx+9,y+341,label,13,MUTED,"mono","lm")
def focus(d, box, t):
    # A quiet moving outline points to the exact control being discussed.
    shade = CYAN if int(t*2)%2==0 else "#4b8d99"
    rr(d,box,None,shade,9,3)
def cursor(d,x,y,t):
    y=y+round(math.sin(t*2.7)*3)
    d.polygon([(x,y),(x,y+21),(x+6,y+15),(x+11,y+25),(x+15,y+23),(x+10,y+13),(x+21,y+12)],fill=WHITE,outline=BG)
def guide_frame(index, time, total, poster=False):
    im=Image.new("RGB",(W,H),BG); d=ImageDraw.Draw(im)
    # Large restrained graphic grid behind the native-terminal demonstration.
    for x in range(0, W, 80): d.line((x,92,x,H-95),fill="#0d131b")
    for y in range(112,H-80,80): d.line((0,y,W,y),fill="#0d131b")
    tx(d,42,38,"INFOCHAIN.",21,WHITE,"mono")
    tx(d,1238,40,"ILLUSTRATIVE DEMO  /  SEPOLIA",13,CYAN,"mono","ra")
    d.line((42,78,1238,78),fill="#28333d")
    duration, title, subtitle, explanation=SCENES[index]
    tx(d,44,138,["GET STARTED","WALLET","TRADE","REVIEW","POSITIONS","STRATEGY LAB"][index],14,CYAN,"mono")
    multiline(d,40,181,title,57,WHITE,"bold",2)
    wrap(d,44,334,subtitle,430,23,WHITE,6,"bold")
    wrap(d,44,408,explanation,428,21,MUTED,8)
    if index in (0,1,2):
        shell(d,wallet="Connect wallet" if index<2 else "Sepolia · Demo")
        chart(d,535,187,332,387); ticket(d,fill=index==2)
        if index==0:
            focus(d,(533,127,1229,177),time)
            if poster:
                rr(d,(720,342,814,436),"#183c46","#80dfeb",47,2)
                d.polygon([(755,366),(755,413),(790,389)],fill=CYAN)
        elif index==1:
            focus(d,(1007,132,1217,172),time); cursor(d,1145,165,time)
            rr(d,(600,249,1169,496),"#101923","#4c6977",15,2)
            tx(d,626,277,"Connect wallet",27,WHITE,"bold")
            tx(d,626,329,"Network",16,MUTED)
            rr(d,(626,357,1143,414),"#152d35","#4d8390",8,2)
            d.ellipse((646,378,658,390),fill=CYAN)
            tx(d,673,386,"Arbitrum Sepolia",21,WHITE,"normal","lm")
            tx(d,626,444,"Test tokens only · never enter a seed phrase",15,AMBER)
        else:
            stage=min(3,int(time/3))
            coords=[(889,221,1214,316),(889,322,1214,363),(889,365,1214,480),(889,485,1214,550)]
            focus(d,coords[stage],time)
            cursor(d,coords[stage][2]-33,coords[stage][3]-13,time)
    elif index==3:
        shell(d,wallet="Sepolia · Demo")
        tx(d,552,200,"Order review",24,WHITE,"bold")
        rr(d,(552,243,1209,460),"#0b1118",EDGE,12)
        items=[("Position size","$10 (example)"),("Estimated liquidation","Review estimate"),("Fees / slippage","Inspect quote"),("Guardrails","Must pass")]
        for j,(k,v) in enumerate(items):
            yy=260+j*46; tx(d,573,yy,k,18,MUTED); tx(d,1188,yy,v,18,WHITE,"mono","ra")
            if j<3:d.line((573,yy+33,1188,yy+33),fill="#27313c")
        rr(d,(552,477,1209,532),"#18343a","#4e8591",9)
        tx(d,880,505,"Confirm intended transaction in wallet",19,CYAN,"bold","mm")
        tx(d,552,546,"Demo only · nothing is signed or submitted",14,AMBER,"mono")
        focus(d,(549,474,1212,535),time)
        cursor(d,1100,521,time)
    elif index==4:
        shell(d,wallet="Sepolia · Demo")
        tx(d,550,200,"Orders & position management",23,WHITE,"bold")
        for j,(label,w) in enumerate([("POSITIONS",170),("OPEN ORDERS",180),("TRADE HISTORY",230)]):
            pill(d,550+sum([170,180,230][:j])+j*9,242,w,label,j==min(2,int(time/3.3)))
        tx(d,552,302,"Example lifecycle",14,MUTED,"mono")
        rows=[("Request confirmed","Not a fill",AMBER),("Keeper executed","Verify evidence",CYAN),("Position / stop coverage","Check current state",MUTED)]
        for j,(a,b,c) in enumerate(rows):
            yy=331+j*67
            rr(d,(552,yy,1209,yy+54),"#0b1118",EDGE,7)
            tx(d,570,yy+27,a,19,WHITE,"normal","lm")
            tx(d,1188,yy+27,b,18,c,"normal","rm")
        tx(d,555,549,"Example states · no trade history fabricated",14,AMBER,"mono")
    else:
        shell(d,active="AI Studio",wallet="Sepolia · Owner pilot")
        tx(d,553,198,"Strategy Lab",25,WHITE,"bold")
        rr(d,(550,238,1209,351),"#0b1118",EDGE,9)
        tx(d,566,249,"SIGNAL RULES (EXAMPLE)",13,MUTED,"mono")
        tx(d,566,281,"BTC long signal · 4h · RSI(14) crosses above 30",16,WHITE,"mono")
        button(d,550,368,319,"COMPILE STRATEGY",True)
        button(d,882,368,327,"EVALUATE ON GMX CANDLES")
        rr(d,(550,430,1209,528),"#10212a","#365360",10)
        tx(d,568,449,"Trade  →  Paper Trading",22,CYAN,"bold")
        tx(d,568,486,"Save rules · simulate with virtual funds",17,WHITE)
        tx(d,551,548,"Owner pilot · no automatic wallet orders",14,AMBER,"mono")
        focus(d,(548,366,1211,416) if time<5 else (548,428,1211,530),time)
        cursor(d,1139,407 if time<5 else 512,time)
    # Progress is a genuine playback progress indicator in the video itself.
    d.line((43,630,1237,630),fill="#26313d",width=2)
    d.line((43,630,43+1194*min(1,(total+time)/DURATION),630),fill=CYAN,width=3)
    tx(d,43,658,f"{index+1:02d} / {len(SCENES):02d}",14,MUTED,"mono")
    tx(d,1237,658,"INFOCHAIN  /  PRODUCT WALKTHROUGH",14,MUTED,"mono","ra")
    return im

guide_frame(0,0,0,True).save(OUT/"trading-poster.webp",quality=82)
cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-an","-vf","scale=1024:576:flags=lanczos","-c:v","libx264","-preset","fast","-crf","29","-tune","animation","-pix_fmt","yuv420p","-movflags","+faststart",str(OUT/"trading-walkthrough.mp4")]
with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
    assert proc.stdin is not None
    elapsed=0
    for index,(seconds,*_) in enumerate(SCENES):
        # Render only 4 distinct frames per second; duplicate them at 15fps.
        last_frame = -1
        data = b""
        for i in range(seconds*FPS):
            sample = i//4
            if sample != last_frame:
                data=guide_frame(index,i/FPS,elapsed).tobytes()
                last_frame=sample
            proc.stdin.write(data)
        elapsed+=seconds
    proc.stdin.close()
    if proc.wait(): raise SystemExit("Video encoding failed")
def stamp(n):
    return f"{n//3600:02d}:{(n//60)%60:02d}:{n%60:02d}.000"
vtt=["WEBVTT",""]
elapsed=0
for seconds,_,_,explanation in SCENES:
    vtt += [f"{stamp(elapsed)} --> {stamp(elapsed+seconds)}",explanation,""]
    elapsed+=seconds
(OUT/"trading-walkthrough.vtt").write_text("\n".join(vtt),encoding="utf-8")
