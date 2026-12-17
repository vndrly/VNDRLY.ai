import React from 'react';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,it,expect,vi} from 'vitest';
import SectionHeaderControls,{SectionDropdown} from './SectionHeaderControls';
import type {AppNavigationItem} from '@/lib/app-navigation';
vi.mock('@expo/vector-icons',()=>({Feather:({name}:{name:string})=><span>{name}</span>}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00a8b8',foreground:'#ececec',card:'#242426'})}));
const items:AppNavigationItem[]=[
 {key:'work-hub',href:'/work-hub',label:'Work Hub',icon:'briefcase',kind:'standard'},
 {key:'gate',href:'/site-security',label:'SiteCom',icon:'eye',kind:'standard'},
 {key:'university',href:'/work-hub/library',label:'VNDRLY/U',icon:'book-open',kind:'standard'},
];
afterEach(cleanup);
it('keeps the original header switcher on the left and no dropdown in page header',()=>{
 const open=vi.fn();
 render(<SectionHeaderControls title="Work Hub" menuLabel="Open workspace menu" onOpenMenu={open} actions={null}/>);
 expect(screen.queryByTestId('section-dropdown')).toBeNull();
 const menu=screen.getByTestId('section-switcher');
 expect(screen.getByTestId('section-header-right').contains(menu)).toBe(false);
 fireEvent.click(menu);expect(open).toHaveBeenCalledOnce();
});
it('uses canonical role-filtered entries and actions in the navigation pane dropdown',()=>{
 const select=vi.fn();
 render(<SectionDropdown label="Open workspace menu" items={items} activeKey="gate" onSelect={select}/>);
 fireEvent.click(screen.getByTestId('section-dropdown'));
 for(const item of items)expect(screen.getByTestId('section-dropdown-option-'+item.key).textContent).toContain(item.label);
 expect(screen.queryByTestId('section-dropdown-option-admin')).toBeNull();
 fireEvent.click(screen.getByTestId('section-dropdown-option-work-hub'));
 expect(select).toHaveBeenCalledWith(items[0]);
});
it('preserves the landscape left switcher and its existing callback',()=>{
 const open=vi.fn();
 render(<SectionHeaderControls title="Work Hub" menuLabel="Open workspace menu" onOpenMenu={open} actions={null}/>);
 const menu=screen.getByRole('button',{name:'Open workspace menu'});
 expect(menu.contains(screen.getByText('Work Hub'))).toBe(true);
 expect(screen.getByTestId('section-header-right').contains(menu)).toBe(false);
 expect(screen.queryByTestId('section-dropdown')).toBeNull();
 fireEvent.click(menu);expect(open).toHaveBeenCalledOnce();
});

it('cancels the centered selector without navigating',()=>{
 const select=vi.fn();
 render(<SectionDropdown label="Open workspace menu" items={items} activeKey="gate" onSelect={select}/>);
 fireEvent.click(screen.getByTestId('section-dropdown'));
 expect(screen.getByRole('dialog',{name:'Open workspace menu'})).toBeTruthy();
 fireEvent.click(screen.getByLabelText('Dismiss Open workspace menu'));
 expect(screen.queryByRole('dialog',{name:'Open workspace menu'})).toBeNull();
 expect(select).not.toHaveBeenCalled();
});

it('shows Ask V in the trigger and selected option instead of SiteCom',()=>{
 const askv:AppNavigationItem={key:'askv',href:'/(tabs)/askv',label:'Ask V',icon:'zap',kind:'standard'};
 render(<SectionDropdown label="Open workspace menu" items={[...items,askv]} activeKey="askv" onSelect={()=>{}}/>);
 expect(screen.getByTestId('section-dropdown').textContent).toContain('Ask V');
 fireEvent.click(screen.getByTestId('section-dropdown'));
 expect(getComputedStyle(screen.getByTestId('section-dropdown-option-askv')).backgroundColor).toBe('rgb(48, 48, 52)');
 expect(getComputedStyle(screen.getByTestId('section-dropdown-option-gate')).backgroundColor).toBe('rgb(48, 48, 52)');
});
