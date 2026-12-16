import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {Image,Platform} from 'react-native';
const m=vi.hoisted(()=>({pick:vi.fn(),upload:vi.fn(),current:true}));
vi.mock('@/lib/meeting-files',()=>({pickMeetingFile:m.pick}));
vi.mock('@/lib/credential-documents',()=>({uploadCredentialDocument:m.upload}));
vi.mock('@/lib/auth',()=>({captureAuthScope:()=>({}),isAuthScopeCurrent:()=>m.current}));
vi.mock('./work-hub/WorkHubMiniCardButton',()=>({default:({children,onPress,disabled}:any)=><button disabled={disabled} onClick={onPress}>{children}</button>}));
import CredentialPhotoCapture from './CredentialPhotoCapture';
const originalOS=Platform.OS;
beforeEach(()=>{Object.defineProperty(Platform,'OS',{value:'ios',configurable:true,writable:true});m.current=true;m.pick.mockResolvedValue({bytes:new Uint8Array([1,2,3]),name:'credential.jpg',type:'image/jpeg'});m.upload.mockResolvedValue('/api/storage/objects/credential');vi.spyOn(Image,'getSize').mockImplementation((_uri,success)=>{success(856,540);});});
afterEach(()=>{cleanup();m.pick.mockReset();m.upload.mockReset();vi.restoreAllMocks();Object.defineProperty(Platform,'OS',{value:originalOS,configurable:true,writable:true});});
it('requires an explicit attachment and retains the original single certificate bytes',async()=>{
 const captured=vi.fn();render(<CredentialPhotoCapture onCapture={captured}/>);
 fireEvent.click(screen.getByRole('button',{name:'Certificate'}));expect(m.pick).not.toHaveBeenCalled();expect(m.upload).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Add certificate photo'}));await screen.findByRole('button',{name:'Attach photos'});expect(m.upload).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Attach photos'}));await waitFor(()=>expect(m.upload).toHaveBeenCalledWith('photos',expect.objectContaining({bytes:new Uint8Array([1,2,3]),name:'credential.jpg',type:'image/jpeg'})));expect(captured).toHaveBeenCalledWith('/api/storage/objects/credential');
});
it('clears prior front/back selection when the credential format changes',async()=>{
 render(<CredentialPhotoCapture onCapture={vi.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Landscape card'}));
 fireEvent.click(screen.getByRole('button',{name:'Add front photo'}));await screen.findByRole('button',{name:'Attach photos'});
 expect(screen.getByRole('button',{name:'Add back photo (optional)'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Certificate'}));
 expect(screen.queryByRole('button',{name:'Attach photos'})).toBeNull();expect(screen.queryByRole('button',{name:'Add back photo (optional)'})).toBeNull();expect(m.upload).not.toHaveBeenCalled();
});
it('rejects an account change before uploading a staged credential',async()=>{
 render(<CredentialPhotoCapture onCapture={vi.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Certificate'}));fireEvent.click(screen.getByRole('button',{name:'Add certificate photo'}));await screen.findByRole('button',{name:'Attach photos'});
 m.current=false;fireEvent.click(screen.getByRole('button',{name:'Attach photos'}));await screen.findByText('Account changed. Reopen the form.');expect(m.upload).not.toHaveBeenCalled();
});
