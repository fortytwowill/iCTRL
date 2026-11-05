import { useReducedMotion } from "@mantine/hooks";

export const useMotionVariants = () => {
  const reduced = useReducedMotion();
  return {
    fadeIn: reduced ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 } },
    slideUp: reduced
      ? {}
      : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
    scaleIn: reduced
      ? {}
      : { initial: { opacity: 0, scale: 0.97 }, animate: { opacity: 1, scale: 1 } },
    staggerContainer: reduced
      ? {}
      : { animate: { transition: { staggerChildren: 0.06 } } },
    staggerItem: reduced
      ? {}
      : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } },
  };
};