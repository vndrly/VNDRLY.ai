import React from 'react';
export const View=({children,onLayout,...props}:any)=><div>{children}</div>;
export const Text=({children}:any)=><span>{children}</span>;
export const Image=()=>null;
export const Pressable=({children,onPress,accessibilityLabel}:any)=><button aria-label={accessibilityLabel} onClick={onPress}>{children}</button>;
export const StyleSheet={create:(value:any)=>value};
export const NativeModules={}; export class NativeEventEmitter {}
