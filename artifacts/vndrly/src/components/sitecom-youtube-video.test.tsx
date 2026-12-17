import {act,cleanup,render,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({load:vi.fn(),create:vi.fn()}));
vi.mock('@/lib/youtube-demo-player',()=>({loadYouTubeDemoAPI:m.load}));
import SiteComYouTubeVideo from './sitecom-youtube-video';
beforeEach(()=>{m.load.mockReset();m.create.mockReset();});
afterEach(cleanup);
function mount(){const attach=vi.fn();return {...render(<SiteComYouTubeVideo id="fixture" title="Recorded demo" attach={attach} onState={vi.fn()} onError={vi.fn()}/>),attach};}
it('can leave a page before YouTube installs its player methods',async()=>{
 m.load.mockResolvedValue({Player:class{constructor(){m.create();}}});
 const view=mount();await waitFor(()=>expect(m.create).toHaveBeenCalledOnce());
 expect(()=>view.unmount()).not.toThrow();expect(view.attach).toHaveBeenCalledWith(null);
});
it('still destroys a player when muting a detached iframe throws',async()=>{
 const destroy=vi.fn();m.load.mockResolvedValue({Player:class{constructor(){m.create();}mute(){throw Error('Detached iframe');}destroy=destroy;}});
 const view=mount();await waitFor(()=>expect(m.create).toHaveBeenCalledOnce());
 expect(()=>view.unmount()).not.toThrow();expect(destroy).toHaveBeenCalledOnce();
});
it('does not create a late player after leaving the page',async()=>{
 let resolve!:(value:unknown)=>void;m.load.mockReturnValue(new Promise(done=>{resolve=done;}));
 const view=mount();view.unmount();
 await act(async()=>resolve({Player:class{constructor(){m.create();}}}));
 expect(m.create).not.toHaveBeenCalled();
});
