import React from 'react';

export default function MizanLogo({ size = 42 }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-700 p-1.5 shadow-lg shadow-emerald-600/25 flex items-center justify-center group shrink-0"
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-label="Mizan AI balance scale logo"
      >
        {/* Base & central pillar */}
        <path
          d="M15 40H33M24 10V40"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="24" cy="10" r="3" fill="#FDE047" />

        {/* Animated balance beam + pans */}
        <g className="origin-[24px_14px] group-hover:animate-beam-float">
          <path
            d="M8 16L24 13L40 16"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Left pan strings & dish */}
          <path d="M10 16L6.5 26H13.5L10 16Z" stroke="#E2E8F0" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M5 26C5 29.2 7.2 31.5 10 31.5C12.8 31.5 15 29.2 15 26H5Z" fill="#FDE047" />

          {/* Right pan strings & dish */}
          <path d="M38 16L34.5 26H41.5L38 16Z" stroke="#E2E8F0" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M33 26C33 29.2 35.2 31.5 38 31.5C40.8 31.5 43 29.2 43 26H33Z" fill="#6EE7B7" />
        </g>
      </svg>
    </div>
  );
}
