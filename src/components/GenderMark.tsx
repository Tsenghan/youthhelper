import React from 'react';

interface GenderMarkProps {
  gender: '男' | '女' | '';
  className?: string;
}

export const GenderMark: React.FC<GenderMarkProps> = ({ gender, className = '' }) => {
  if (gender === '男') {
    return (
      <span
        title="男"
        aria-label="男"
        className={`inline-block font-medium text-[#3B6287] ${className}`}
      >
        ♂
      </span>
    );
  }
  if (gender === '女') {
    return (
      <span
        title="女"
        aria-label="女"
        className={`inline-block font-medium text-[#A85866] ${className}`}
      >
        ♀
      </span>
    );
  }
  return null;
};
