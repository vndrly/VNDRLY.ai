internal static class ConversationDesktopPresentation
{
    // Presentation stays in the Windows application; shared web/iOS pages are unchanged.
    internal const string Script = @"addEventListener('DOMContentLoaded',()=>{
      if(location.pathname!=='/work-hub/conversation-bridge')return;
      const style=document.createElement('style');
      style.textContent=`
        html,body,#root{background:transparent!important;margin:0}
        .hub-native-conversation :is(input:not([type=checkbox]),textarea,select){background:rgba(39,70,95,.5)!important;color:#ececec!important;border:1px solid var(--brand-primary)!important;border-radius:18px!important;box-sizing:border-box;padding-left:14px!important;padding-right:14px!important}
        .hub-native-conversation :is(button:not(.hub-chat-channel-tool),[role=button]){border-radius:18px!important}
        .hub-native-conversation .hub-inline-composer{min-height:48px;align-items:center;padding:0 6px;box-sizing:border-box}
        .hub-native-conversation .hub-inline-composer textarea{border:0!important;border-radius:0!important;background:transparent!important;padding:7px 8px!important;min-height:34px!important}
        .hub-native-conversation .hub-inline-composer .hub-conversation-tool{width:36px!important;height:36px!important;min-height:0!important;min-width:0!important;padding:0!important;border:0!important;border-radius:8px!important;background:transparent!important;color:white;box-shadow:none!important;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
        .hub-native-conversation .hub-inline-composer .hub-conversation-tool svg{width:24px!important;height:24px!important;stroke-width:2}
        .hub-native-conversation .hub-inline-composer .hub-conversation-tool:hover:not(:disabled){color:var(--brand-primary)}
        .hub-native-conversation .hub-inline-composer .hub-conversation-tool:focus-visible{outline:2px solid var(--brand-primary);outline-offset:2px}
        .hub-native-conversation .hub-inline-composer .hub-conversation-tool:disabled{opacity:.5;cursor:not-allowed}
        .hub-native-conversation .hub-chat-composer{padding-bottom:0!important}
        .hub-native-conversation :is(.hub-note-editor,.hub-receipt-editor) button{background:rgba(39,70,95,.5);color:#ececec;border-color:var(--brand-primary);border-radius:18px}
        .hub-note-editor>div:has(> .hub-branded-select-wrap),.hub-receipt-toolbar{display:flex!important;width:100%;gap:0!important}
        .hub-note-editor>div:has(> .hub-branded-select-wrap)>.hub-branded-select-wrap,.hub-receipt-toolbar>.hub-branded-select-wrap{display:block!important;flex:1!important;width:100%!important;min-width:0}
        .hub-note-editor>div:has(> .hub-branded-select-wrap) select,.hub-receipt-toolbar select{width:100%!important}
        .hub-note-editor>div:has(> .hub-branded-select-wrap)>button,.hub-receipt-toolbar>button{display:none!important}
        .vwin-selector-label{display:block;font-size:12px;color:#c9d4df}
        .hub-chat-members>div>p:first-child{display:none!important}
        .hub-conversation-drawer button[aria-label=History]{display:none!important}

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
        document.querySelectorAll('.hub-note-editor,.hub-receipt-editor').forEach(editor=>{
          if(!editor.querySelector('.vwin-selector-label')){const label=document.createElement('label');label.className='vwin-selector-label';label.textContent='Add New or Edit existing from dropdown';editor.prepend(label);}
        });
        document.querySelectorAll('.hub-native-conversation .hub-chat-send svg.lucide-chevron-right:not([data-vwin-submit])').forEach(svg=>{svg.dataset.vwinSubmit='true';const path=svg.querySelector('path');if(path)path.setAttribute('d','M12 19V5 M5 12l7-7 7 7');});
        const tools=document.querySelector('.hub-conversation-drawer .hub-conversation-toolbar-group');
        if(tools&&!tools.querySelector('[data-vwin-back]')){const back=document.createElement('button');back.type='button';back.dataset.vwinBack='';back.className='hub-conversation-tool';back.textContent='←';back.title='Back to chat';back.setAttribute('aria-label','Back to chat');back.onclick=()=>window.chrome?.webview?.postMessage({type:'conversation-close',channel:new URLSearchParams(location.search).get('channel')});tools.prepend(back);}

        document.querySelectorAll('.company-file-library .file-library-actions button').forEach(button=>{
          [...button.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE && node.textContent.trim()==='Choose file').forEach(node=>{node.textContent='Add file';});
        });
        document.querySelectorAll('.company-file-library .file-library-actions>span').forEach(label=>{
          if(label.textContent.trim()==='No file selected')label.textContent='';
        });
      };
      document.addEventListener('keydown',event=>{if(event.key!=='Enter'||event.shiftKey||event.isComposing||!event.target.matches('.hub-native-conversation .hub-chat-input'))return;event.preventDefault();const form=event.target.closest('form');const send=form?.querySelector('.hub-chat-send');if(send&&!send.disabled)form.requestSubmit(send);});
      document.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;const label=button.getAttribute('aria-label');const tool=label==='Files'?'shared':label==='People'||label==='People and groups'?'people':null;if(tool){event.preventDefault();event.stopImmediatePropagation();window.chrome?.webview?.postMessage({type:'conversation-native-tool',tool,channel:new URLSearchParams(location.search).get('channel')});}},true);
      labelFiles();new MutationObserver(labelFiles).observe(document.body,{childList:true,subtree:true,characterData:true});
    });";
}
