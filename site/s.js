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
      d.appendChild(document.createTextNode(m?m[1]:l));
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
