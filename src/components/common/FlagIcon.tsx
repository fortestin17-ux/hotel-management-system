import React from 'react';

interface FlagIconProps {
  countryCode: string;
  className?: string;
}

export const FlagIcon: React.FC<FlagIconProps> = ({ countryCode, className = '' }) => {
  const code = countryCode.toLowerCase();
  
  return (
    <span
      className={`fi fi-${code} inline-block w-[20px] h-[15px] bg-cover bg-center rounded-[2px] border border-black/15 dark:border-white/20 shadow-2xs shrink-0 ${className}`}
      aria-hidden="true"
    />
  );
};
