internal static class ConversationDesktopPresentation
{
    // Presentation stays in the Windows application; shared web/iOS pages are unchanged.
    internal const string Script = @"addEventListener('DOMContentLoaded',()=>{
      if(location.pathname!=='/work-hub/conversation-bridge')return;
      const style=document.createElement('style');
      style.textContent=`
        html,body,#root{background:transparent!important;margin:0}
        .hub-note-editor>div:first-child{display:none!important}
        .company-file-library{display:grid;gap:16px;width:100%;min-width:0;box-sizing:border-box;container-type:inline-size}
        .company-file-library>.file-library-field{display:grid;gap:6px;font-size:12px;color:#c9d4df}
        .company-file-library>.file-library-field :is(select,.hub-branded-select-wrap),
        .company-file-library .file-library-search :is(select,.hub-branded-select-wrap){width:100%;box-sizing:border-box}
        .company-file-library .file-library-search{display:grid;grid-template-columns:minmax(0,1fr) minmax(125px,150px);align-items:center;gap:10px;margin:0}
        .company-file-library .file-library-search>label{grid-column:2;grid-row:1}
        .company-file-library .file-library-search>input{grid-column:1;grid-row:1;width:100%;min-width:0;min-height:42px;padding:9px 14px;box-sizing:border-box}
        .company-file-library input[type=file]{display:none!important}
        .company-file-library .file-library-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;min-width:0}
        .company-file-library .file-library-actions>span{min-width:0;overflow-wrap:anywhere;font-size:12px;color:#c9d4df}
        .company-file-library .file-library-actions>button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:8px 12px;border:1px solid var(--brand-primary);border-radius:9px;background:rgba(39,70,95,.5);color:#ececec;font-size:12px}
        .company-file-library .file-library-actions>button svg{width:18px;height:18px;flex:none;margin:0}
        .company-file-library>[data-slot=card]{padding:12px!important;border:1px solid var(--brand-primary)!important;background:transparent!important}
        .company-file-library>[data-slot=card]>[data-slot=card-content]{padding:0}
        @container(max-width:360px){.company-file-library .file-library-search{grid-template-columns:minmax(0,1fr)}.company-file-library .file-library-search>label{grid-column:1;grid-row:2}}
      `;
      document.head.append(style);
      const labelFiles=()=>{
        document.querySelectorAll('.company-file-library .file-library-actions button').forEach(button=>{
          [...button.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE && node.textContent.trim()==='Choose file').forEach(node=>{node.textContent='Add file';});
        });
        document.querySelectorAll('.company-file-library .file-library-actions>span').forEach(label=>{
          if(label.textContent.trim()==='No file selected')label.textContent='';
        });
      };
      labelFiles();new MutationObserver(labelFiles).observe(document.body,{childList:true,subtree:true,characterData:true});
    });";
}
