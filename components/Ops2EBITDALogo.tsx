import React from 'react';

export function Ops2EBITDALogo({ className = "" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`}>
      Ops<span className="wordmark__two">2</span>EBITDA
    </span>
  );
}
