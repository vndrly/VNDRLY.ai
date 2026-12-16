import React,{useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,View,useWindowDimensions} from 'react-native';
import Animated,{cancelAnimation,Easing,useAnimatedStyle,useSharedValue,withRepeat,withSequence,withTiming} from 'react-native-reanimated';
export default function ProfileAttention({needed,children}:{needed:boolean;children:React.ReactNode}){
 const target=useRef<View>(null),{width,height}=useWindowDimensions(),[visible,setVisible]=useState(false),[reduced,setReduced]=useState(true),phase=useSharedValue(0);
 useEffect(()=>{let active=true;void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReduced(value);});const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);return()=>{active=false;listener.remove();};},[]);
 useEffect(()=>{if(visible)return;const measure=()=>target.current?.measureInWindow((x,y,w,h)=>{if(w>0&&h>0&&x<width&&x+w>0&&y<height&&y+h>0)setVisible(true);});measure();const timer=setInterval(measure,200);return()=>clearInterval(timer);},[visible,width,height]);
 useEffect(()=>{cancelAnimation(phase);phase.value=0;if(needed&&visible&&!reduced)phase.value=withRepeat(withSequence(withTiming(1,{duration:800,easing:Easing.bezier(.42,0,.58,1)}),withTiming(0,{duration:800,easing:Easing.bezier(.42,0,.58,1)})),3,false);return()=>cancelAnimation(phase);},[needed,visible,reduced]);
 const animation=useAnimatedStyle(()=>({transform:[{scale:1+.045*phase.value}],filter:[{brightness:1+.18*phase.value}]}));
 return <Animated.View ref={target} style={animation}>{children}</Animated.View>;
}
