import React from 'react';

export default function MizanLogo({ size = 38 }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative rounded-xl bg-zinc-950 dark:bg-emerald-600 p-1.5 shadow-sm ring-1 ring-black/10 dark:ring-white/15 flex items-center justify-center group shrink-0"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-label="Mizan AI balance scale logo"
      >
        {/* Minimal architectural balance pedestal */}
        <path
          d="M12.5 33H27.5M20 8V33"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="20" cy="8" r="2.3" fill="#F59E0B" />

        {/* Subtle animated balance beam & geometric dishes */}
        <g className="origin-[20px_12px] group-hover:animate-beam-float">
          <path
            d="M7 13.5L20 11L33 13.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M9 13.5L6.2 21.5H11.8L9 13.5Z" stroke="#A1A1AA" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M5 21.5C5 23.8 6.8 25.5 9 25.5C11.2 25.5 13 23.8 13 21.5H5Z" fill="#10B981" className="dark:fill-amber-300" />

          <path d="M31 13.5L28.2 21.5H33.8L31 13.5Z" stroke="#A1A1AA" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M27 21.5C27 23.8 28.8 25.5 31 25.5C33.2 25.5 35 23.8 35 21.5H27Z" fill="#F59E0B" className="dark:fill-white" />
        </g>
      </svg>
    </div>
  );
}
