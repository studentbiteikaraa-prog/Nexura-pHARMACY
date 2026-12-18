import { useEffect, useState } from 'react';
import { animate } from 'motion/react';

interface AnimatedCounterProps {
  value: number;
  formatter?: (n: number) => string;
  duration?: number;
}

export function AnimatedCounter({ value, formatter, duration = 0.55 }: AnimatedCounterProps) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const controls = animate(0, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value, duration]);

  return <>{formatter ? formatter(display) : Math.round(display).toLocaleString()}</>;
}
