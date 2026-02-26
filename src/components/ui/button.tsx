import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold ring-offset-background transition-[background-color,color,border-color,box-shadow,transform] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:transform-none [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 hover:-translate-y-0.5 active:translate-y-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[0_2px_0_hsl(var(--primary)/0.35)] hover:bg-primary/95 hover:shadow-[0_12px_18px_hsl(var(--primary)/0.22)]",
        destructive: "bg-destructive text-destructive-foreground shadow-[0_2px_0_hsl(var(--destructive)/0.35)] hover:bg-destructive/95 hover:shadow-[0_12px_18px_hsl(var(--destructive)/0.22)]",
        outline: "border border-input bg-card text-foreground shadow-[0_1px_0_hsl(var(--border)/0.9)] hover:bg-secondary hover:text-secondary-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-[0_1px_0_hsl(var(--border)/0.9)] hover:bg-secondary/85",
        ghost: "text-muted-foreground hover:bg-secondary hover:text-foreground shadow-none hover:shadow-[0_1px_0_hsl(var(--border)/0.9)]",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const typeProps = asChild ? (type ? { type } : {}) : { type: type ?? "button" };
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...typeProps}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
