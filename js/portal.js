// Keep bookmarks to the original point explorer working.
function openExample() {
  const {hash,search}=location;
  if (!["#explorer","#guide-example","#street-scale"].includes(hash)) return false;
  location.replace("explorer.html"+search+(hash==="#explorer"?"":hash));
  return true;
}

window.addEventListener("hashchange",openExample);
const panel=document.getElementById("panel");
document.getElementById("sources").onclick=()=>{
  document.getElementById("panel-title").textContent="Imagery & credits";
  document.getElementById("content").replaceChildren(document.getElementById("imagery").content.cloneNode(true));
  panel.showModal();
  panel.scrollTop=0;
};
document.getElementById("close").onclick=()=>panel.close();
panel.onclick=event=>{ if(event.target===panel) panel.close() };

if (!openExample()) await import("./journey/main.js");
