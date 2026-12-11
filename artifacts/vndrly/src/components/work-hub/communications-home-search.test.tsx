import React from 'react';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const navigate=vi.hoisted(()=>vi.fn());
vi.mock('wouter',()=>({useLocation:()=>['/work-hub/chat',navigate]}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{language:'en'}})}));
vi.mock('./chrome',()=>({WorkHubMiniCardButton:({children,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>)=><button {...props}>{children}</button>}));
import CommunicationsHomeSearch from './communications-home-search';
afterEach(()=>{cleanup();navigate.mockClear();});
it('preserves the existing two-character search threshold and encoded Work Hub search route',()=>{
 render(<CommunicationsHomeSearch/>);
 const input=screen.getByRole('searchbox',{name:'Search Work Hub'});
 fireEvent.change(input,{target:{value:'a'}});
 fireEvent.submit(screen.getByRole('search'));
 expect(navigate).not.toHaveBeenCalled();
 fireEvent.change(input,{target:{value:'  gate notes  '}});
 fireEvent.submit(screen.getByRole('search'));
 expect(navigate).toHaveBeenCalledWith('/work-hub/search?q=gate%20notes');
});
