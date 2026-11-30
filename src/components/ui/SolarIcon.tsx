import React from 'react';
import { Icon, addCollection } from '@iconify/react';
import solarIcons from '@iconify-json/solar/icons.json';

// Register the Solar icon collection locally for instant, offline-safe rendering.
addCollection(solarIcons as any);

export interface SolarIconProps {
  name: string;
  active?: boolean;
  size?: number;
  className?: string;
}

/**
 * Renders a Solar Icon strictly using Linear by default and Bold for active/selected states.
 * Pass the base name without variant suffix (e.g., "home-2", "buildings-2", "shield-check").
 */
export const SolarIcon: React.FC<SolarIconProps> = ({
  name,
  active = false,
  size = 18,
  className = '',
}) => {
  const variant = active ? 'bold' : 'linear';
  const cleanName = name.replace(/^solar:/, '').replace(/-(linear|bold|outline|broken)$/, '');
  return (
    <Icon
      icon={`solar:${cleanName}-${variant}`}
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    />
  );
};
