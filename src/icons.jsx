import React from 'react';
import {
  ShieldCheck, Users, Sparkles, Stethoscope, Crown, Syringe, Droplet, AlignCenterHorizontal, Baby, Gem,
  HandHeart, Microscope,
} from 'lucide-react';

const base = (size, strokeWidth, rest) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', ...rest,
});

export function ToothIcon({ size = 24, strokeWidth = 1.8, ...rest }) {
  return (
    <svg {...base(size, strokeWidth, rest)}>
      <path d="M8 3.5C5.5 3.5 3.5 5.5 3.5 8.5c0 2 .9 3.4 1.5 5.4.6 2.2.9 6.6 2.6 6.6 1.7 0 1.5-4 2.9-4h3c1.4 0 1.2 4 2.9 4 1.7 0 2-4.4 2.6-6.6.6-2 1.5-3.4 1.5-5.4 0-3-2-5-4.5-5-1.3 0-2 .6-3.5.6S9.3 3.5 8 3.5z" />
    </svg>
  );
}

/* tooth crown on a screw */
export function ImplantIcon({ size = 24, strokeWidth = 1.8, ...rest }) {
  return (
    <svg {...base(size, strokeWidth, rest)}>
      <path d="M7.5 2.5h9c1.4 0 2.5 1.2 2.5 2.8 0 2-1 3.4-1.6 4.7H6.6C6 8.7 5 7.3 5 5.3c0-1.600 1.100-2.800 2.500-2.800z" />
      <path d="M8.5 12.5h7M9 15h6M9.800 17.500h4.400M12 19.500v2" />
    </svg>
  );
}

/* teeth with a wire and brackets */
export function BracesIcon({ size = 24, strokeWidth = 1.8, ...rest }) {
  return (
    <svg {...base(size, strokeWidth, rest)}>
      <rect x="2.500" y="6.500" width="19" height="11" rx="5" />
      <path d="M2.500 12h19M8.800 6.500v11M15.200 6.500v11" />
      <rect x="5" y="10.600" width="1.800" height="2.800" rx=".5" />
      <rect x="11.100" y="10.600" width="1.800" height="2.800" rx=".5" />
      <rect x="17.200" y="10.600" width="1.800" height="2.800" rx=".5" />
    </svg>
  );
}

const iconMap = {
  tooth: ToothIcon, implant: ImplantIcon, braces: BracesIcon,
  syringe: Syringe, sparkles: Sparkles, droplet: Droplet, align: AlignCenterHorizontal,
  baby: Baby, crown: Crown, steth: Stethoscope, shield: ShieldCheck, gem: Gem, users: Users,
  hand: HandHeart, micro: Microscope,
};

export const Icon = ({ name, size = 24, ...rest }) => {
  const C = iconMap[name] || ToothIcon;
  return <C size={size} strokeWidth={1.8} aria-hidden="true" {...rest} />;
};
