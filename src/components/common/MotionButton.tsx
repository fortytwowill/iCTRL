import React, { forwardRef, type ComponentPropsWithoutRef } from "react";
import { Button, type ButtonProps } from "@mantine/core";
import { motion } from "motion/react";

import { useReducedMotion } from "@mantine/hooks";

// Mantine's Button is polymorphic, so motion.create widens its props to a union
// TypeScript cannot reconcile with the concrete props we forward. Since Mantine
// v9 that union is also too wide to satisfy motion.create's own parameter type,
// so the Button goes in narrowed as well. The public MotionButton signature
// below stays fully typed; only this seam is loose.
const MotionBase = motion.create(
  Button as unknown as React.ComponentType<ButtonProps>
) as React.ComponentType<Record<string, unknown>>;

// Callers pass native button attributes too (`type="submit"` on the login
// forms), which ButtonProps alone does not cover.
type MotionButtonProps = ButtonProps &
  Omit<ComponentPropsWithoutRef<"button">, keyof ButtonProps>;

export const MotionButton = forwardRef<HTMLButtonElement, MotionButtonProps>(
  (props, ref) => {
    const reduced = useReducedMotion();
    return (
      <MotionBase
        ref={ref}
        whileHover={reduced ? undefined : { scale: 1.02 }}
        whileTap={reduced ? undefined : { scale: 0.97 }}
        transition={{ duration: 0.15 }}
        {...props}
      />
    );
  }
);