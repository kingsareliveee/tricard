import React from 'react';
import {
  Activity,
  BatteryCharging,
  Box,
  Cpu,
  Gauge,
  Grid3X3,
  Lightbulb,
  Power,
  Radio,
  SlidersHorizontal,
  Sun,
  Thermometer,
  ToggleLeft,
  Volume2,
  Waves,
  Zap,
  Disc,
  Cog,
  CircleDot,
  LayoutGrid,
} from 'lucide-react';

export const PartIcon: React.FC<{ icon: string; size?: number }> = ({ icon, size = 15 }) => {
  switch (icon) {
    case 'grid': return <Grid3X3 size={size} strokeWidth={1.6} />;
    case 'power': return <Power size={size} strokeWidth={1.6} />;
    case 'battery': return <BatteryCharging size={size} strokeWidth={1.6} />;
    case 'wave': return <Activity size={size} strokeWidth={1.6} />;
    case 'sine': return <Waves size={size} strokeWidth={1.6} />;
    case 'chip':
    case 'ic': return <Cpu size={size} strokeWidth={1.6} />;
    case 'cpu': return <Box size={size} strokeWidth={1.6} />;
    case 'gnd': return <Zap size={size} strokeWidth={1.6} />;
    case 'resistor': return <Activity size={size} strokeWidth={1.6} />;
    case 'pot': return <Gauge size={size} strokeWidth={1.6} />;
    case 'capacitor': return <SlidersHorizontal size={size} strokeWidth={1.6} />;
    case 'diode': return <Zap size={size} strokeWidth={1.6} />;
    case 'transistor': return <Cpu size={size} strokeWidth={1.6} />;
    case 'gate': return <LayoutGrid size={size} strokeWidth={1.6} />;
    case 'led': return <Lightbulb size={size} strokeWidth={1.6} />;
    case 'speaker': return <Volume2 size={size} strokeWidth={1.6} />;
    case 'button': return <CircleDot size={size} strokeWidth={1.6} />;
    case 'switch': return <ToggleLeft size={size} strokeWidth={1.6} />;
    case 'sun': return <Sun size={size} strokeWidth={1.6} />;
    case 'thermo': return <Thermometer size={size} strokeWidth={1.6} />;
    case 'radar': return <Radio size={size} strokeWidth={1.6} />;
    case 'display': return <LayoutGrid size={size} strokeWidth={1.6} />;
    case 'motor': return <Cog size={size} strokeWidth={1.6} />;
    case 'servo': return <Gauge size={size} strokeWidth={1.6} />;
    case 'wheel': return <Disc size={size} strokeWidth={1.6} />;
    default: return <Cpu size={size} strokeWidth={1.6} />;
  }
};
