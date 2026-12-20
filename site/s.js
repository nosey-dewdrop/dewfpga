/* commands and copy buttons, written as the home's terminals write them. no motion. */
(function(){
  var CMD=/^(curl|dewfpga|brew|git|cd|make|npm|npx|python3|pip|source|mkdir|cp|mv|rm|ls|cmake|xcode-select|xattr|openFPGALoader|yosys|iverilog|vvp|code|export|chmod|open|bash|\.\/|\/opt\/|~\/)(?=[\s\/]|$)/;
  document.querySelectorAll("main.wrap pre:not(.list)").forEach(function(pre){
    var code=pre.querySelector("code");
    if(!code||code.children.length)return;
    var text=code.textContent.replace(/\s+$/,""),lines=text.split("\n"),more=false,found=false;
    var ok=lines.every(function(l){
      var was=more; more=/\\$/.test(l);
      if(was||!l.trim()||l.charAt(0)==="#")return true;
      if(CMD.test(l)&&!/^dewfpga \S.*\s{3,}[^#\s]/.test(l))return found=true;
      return false;
    });
    if(!ok||!found)return;
    var d=document.createDocumentFragment(); more=false;
    function put(cls,t){var b=document.createElement(cls==="p"?"b":"span");b.className=cls;b.textContent=t;d.appendChild(b)}
    lines.forEach(function(l,i){
      if(i)d.appendChild(document.createTextNode("\n"));
      var was=more; more=/\\$/.test(l);
      if(!was&&l.charAt(0)==="#"){put("c",l);return}
      if(l.trim())put("p",was?"  ":"% ");
      var m=was?null:l.match(/^(.*?)(\s{2,}#.*)$/);
      (m?m[1]:l).split(/(?<=\/)(?=[^\/])/).forEach(function(x,k){   // an address may break after a slash
        if(k)d.appendChild(document.createElement("wbr")); d.appendChild(document.createTextNode(x));
      });
      if(m)put("c",m[2]);
    });
    code.textContent=""; code.appendChild(d);
    pre.classList.add("cmd");
    var given=pre.getAttribute("data-copy");
    if(!given||given==="1")pre.setAttribute("data-copy",text);
  });
  if(!navigator.clipboard)return;
  document.querySelectorAll("pre[data-copy]").forEach(function(pre){
    var b=document.createElement("button"); b.className="copy"; b.type="button"; b.textContent="copy";
    b.onclick=function(){
      var c=pre.querySelector("code");var t=pre.getAttribute("data-copy")==="1"?(c||pre).innerText.trim():pre.getAttribute("data-copy");
      navigator.clipboard.writeText(t).then(function(){b.textContent="done";setTimeout(function(){b.textContent="copy"},1200)});
    };
    pre.appendChild(b);
  });
})();
/* the drawing beside the text and the trace under it: one chip per heading, lit where you are reading */
(function(){
  var main=document.querySelector("main.wrap"),h1=main&&main.querySelector("h1");
  if(!h1||!window.matchMedia)return;
  var wide=matchMedia("(min-width:1280px)"),W=42,LH=16,C=21;
  function esc(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}
  function rep(c,n){return n>0?new Array(n+1).join(c):""}
  function pad(s,n){return s+rep(" ",n-s.length)}
  function b(c,s){return "<b"+(c?' class="'+c+'"':"")+">"+esc(s)+"</b>"}
  // rows are [class, text] or a list of them
  function row(r){
    var parts=!r.length?[]:typeof r[0]==="string"?[r]:r,n=0,h="";
    parts.forEach(function(p){h+=b(p[0],p[1]);n+=p[1].length});
    return b("","|")+" "+h+rep(" ",W-4-n)+" "+b("","|");
  }
  function win(title,rows){
    var x=Math.round((W-title.length)/2);
    return [" "+b("",rep("_",W-2)),b("","| o o o")+rep(" ",x-7)+b("i",title)+rep(" ",W-1-x-title.length)+b("","|"),
      b("","|"+rep("_",W-2)+"|"),row([])].concat(rows.map(row),[row([]),b("","|"+rep("_",W-2)+"|")]);
  }
  function cmd(s){return [["k","% "],["i",s]]}
  var ART={
    cli:function(){return win("lab2 - zsh",[cmd("dewfpga sim tb_room_monitor"),["","tb_room_monitor: 4096 cases, 0 errors"],[],
      cmd("dewfpga flash top_monitor"),["","top_monitor.bit  2.2 MB"],[["","Load SRAM: ["],["l","=================="],["","] 100%"]]])},
    errors:function(){return win("lab2 - zsh",[cmd("dewfpga bit"),["s","design.sv:4: ERROR [undeclared-name]:"],["","summ is not declared anywhere"],
      ["l","Fix: declare it, or check the spelling"]])},
    sv:function(){return win("tb.vcd",[["w","       _   _   _   _   _   _   _"],[["i","clk  "],["w","_| |_| |_| |_| |_| |_| |_| |_"]],
      ["w","         _______________"],[["i","en   "],["w","____|               |_________"]],
      ["w","             _______________"],[["i","q    "],["w","________|               |_____"]]])},
    docs:function(){
      var P=["before you start","install in one line","build the chain by hand","the project folder","your own lab","vs code","what it cannot do"],w=W-4;
      function r(c,s){return "  "+b("","|")+"  "+b(c,pad(s,w-4))+b("","|")}
      return ["   "+b("",rep("_",w-5)),"  "+b("","|"+rep(" ",w-5)+"|\\"),"  "+b("","|")+"  "+b("i",pad("the guide",w-7))+b("","|_\\"),r("","")]
        .concat(P.map(function(p){return r("",p)}),[r("",""),"  "+b("","|"+rep("_",w-2)+"|")]);
    },
    board:function(){
      var n=16,led="",sw="",on=[1,2,6,9,12];
      for(var i=0;i<n;i++){led+=b(on.indexOf(i)<0?"f":"l",on.indexOf(i)<0?".":"*")+" ";sw+=b("",on.indexOf(i)<0?".":"'")+" "}
      function r(h){return b("","|")+h+rep(" ",W-2-h.replace(/<[^>]+>/g,"").length)+b("","|")}
      var pm=b("","::");
      return [" "+b("","____[=]"+rep("_",W-19)+"[::::::]__"),r("   "+b("f","prog")+" "+b("l","*")),
        r("  "+pm+"       "+b(""," _________ ")+rep(" ",15)+pm),r("  "+pm+"       "+b("","|         |")+"     "+b("","[o]")+"       "+pm),
        r("  "+pm+"       "+b("","|")+b("i"," artix-7 ")+b("","|")+"  "+b("","[o][o][o]")+"    "+pm),r("           "+b("","|_________|")+"     "+b("","[o]")),
        r("   "+b("i","basys 3")+"     "+b("s","8.8.8.8")),r(""),r("    "+led),r("    "+sw),b("","|"+rep("_",W-2)+"|")];
    }
  };
  var p=location.pathname.replace(/^\/dewfpga\//,"/"),kind=/^\/(cli|agents)\//.test(p)?"cli":/^\/errors\//.test(p)?"errors":/^\/sv\//.test(p)?"sv":/^\/docs\//.test(p)?"docs":"board";
  var heads=[].slice.call(main.querySelectorAll("h2")),box=document.createElement("div"),size="";
  box.className="pcb"; box.setAttribute("aria-hidden","true"); main.appendChild(box);
  function draw(){
    if(!wide.matches){box.textContent="";size="";return}
    var now=main.clientWidth+"x"+main.clientHeight; if(now===size)return; size=now;
    var top=h1.offsetTop,out=ART[kind](),end=Math.floor((main.clientHeight-top)/LH)-1,flip=1;
    function run(to){            // the trace down to a row, stepping aside on the way when there is room
      var gap=to-out.length,k=Math.min(7,Math.floor((gap-8)/2)),i;
      if(k<3){while(out.length<to)out.push(rep(" ",C)+"|");return}
      out.push(rep(" ",C)+"|",rep(" ",C)+"|");
      for(i=0;i<k;i++)out.push(rep(" ",C+flip*i+(flip<0?-1:1))+(flip>0?"\\":"/"));
      while(out.length<to-k-2)out.push(rep(" ",C+flip*(k+1))+"|");
      for(i=k-1;i>=0;i--)out.push(rep(" ",C+flip*i+(flip<0?-1:1))+(flip>0?"/":"\\"));
      while(out.length<to)out.push(rep(" ",C)+"|");
      flip=-flip;
    }
    heads.forEach(function(h,i){
      var at=Math.round((h.offsetTop+h.offsetHeight/2-top)/LH-.5),t=h.textContent.trim().toLowerCase().replace(/\s+/g," ");
      var r=Math.max(at,out.length+3); if(r-at>9||r+3>end)return;
      if(t.length>30)t=t.slice(0,28).replace(/\s+$/,"")+"..";
      run(r-1);
      var w=t.length+2,x=C-Math.floor(w/2)-1,s=rep(" ",x),g='<span data-h="'+i+'">';
      out.push(s+g+b("","."+rep("-",w)+".")+"</span>",rep(" ",x-2)+"--"+g+b("","(")+' <a href="#'+esc(h.id)+'" tabindex="-1">'+esc(t)+"</a> "+b("",")")+"</span>--",s+g+b("","'"+rep("-",w)+"'")+"</span>");
    });
    run(end); out.push(rep(" ",C)+b("","o"));
    var pre=document.createElement("pre"); pre.style.top=top+"px"; pre.innerHTML=out.join("\n");
    box.textContent=""; box.appendChild(pre); light();
  }
  function light(){
    var on=-1,left=document.documentElement.scrollHeight-innerHeight-scrollY;
    var line=Math.max(innerHeight*.4,innerHeight-left);   // the page's end cannot scroll up: the line comes down to it
    heads.forEach(function(h,i){if(h.getBoundingClientRect().top<line)on=i});
    [].forEach.call(box.querySelectorAll("[data-h]"),function(e){e.classList.toggle("hot",+e.getAttribute("data-h")===on)});
  }
  box.addEventListener("click",function(e){
    var s=e.target.closest&&e.target.closest("[data-h]"); if(!s)return;
    var h=heads[+s.getAttribute("data-h")]; e.preventDefault();
    if(h.id)history.replaceState(null,"","#"+h.id);
    h.scrollIntoView();
  });
  draw(); addEventListener("scroll",light,{passive:true}); addEventListener("resize",draw);
  if(window.ResizeObserver)new ResizeObserver(draw).observe(main);
})();
