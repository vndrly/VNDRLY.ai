import React from 'react';
import {View} from 'react-native';
import WorkHubAwaySettings from './WorkHubAwaySettings';
export default function CalendarAwayRepliesCard({width,onHeight}:{width:number;onHeight:(height:number)=>void}){return <View testID="native-calendar-away" style={{width}} onLayout={event=>onHeight(Math.ceil(event.nativeEvent.layout.height))}><WorkHubAwaySettings inline showSetup/></View>;}
