import type {AttentionItem} from '../../vndrly/src/components/work-hub/attention-items';
export {attentionItems,type AttentionItem} from '../../vndrly/src/components/work-hub/attention-items';

/** Open existing native communication views; identifying an item never changes it. */
export function communicationsAttentionHref(item:AttentionItem) {
 const query=new URLSearchParams();
 if(item.kind==='email') {query.set('view','connected');query.set('accountId',String(item.source.account.id));}
 else if(item.kind==='conversation') {
  query.set('view',item.source.contextKind==='chat'&&!String(item.source.contextId??'').startsWith('group:')?'chat':'channels');
  query.set('channel',String(item.source.id));
 } else if(item.kind==='meeting') {query.set('view','meetings');query.set('meeting',String(item.source.id));}
 else query.set('view',item.kind==='poll'?'polls':item.kind==='notification'?'notifications':'calls');
 return '/work-hub/chat?'+query.toString();
}
