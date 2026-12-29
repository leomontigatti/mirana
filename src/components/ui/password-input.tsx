import {
  PasswordInputControl,
  PasswordInput as PasswordInputPart,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { cn } from "cn";
import { EyeIcon, EyeOffIcon } from "lucide-react";

import { buttonVariants } from "#/components/ui/button.tsx";
import { useFieldRequired } from "#/components/ui/field-required.ts";
import {
  InputGroup,
  InputGroupAddon,
  inputGroupButtonVariants,
  inputGroupControlClassName,
} from "#/components/ui/input-group.tsx";
import { inputClassName } from "#/components/ui/input.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

/**
 * A password, hidden as it is typed, with an eye that shows it. It hides again as its form submits.
 * With `name` alone it is read from the form's `FormData`.
 */
export function PasswordInput(props: {
  name?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  /** `new-password` for one being chosen, so the browser offers no saved one. */
  autoComplete: "current-password" | "new-password";
  required?: boolean;
}) {
  const fieldRequired = useFieldRequired();
  const { onValueChange } = props;
  return (
    <PasswordInputPart
      className="w-full"
      name={props.name}
      value={props.value}
      onValueChange={onValueChange && ((value) => onValueChange(value))}
      autoComplete={props.autoComplete}
      required={props.required ?? fieldRequired}
    >
      <InputGroup>
        <PasswordInputControl className={cn(inputClassName, inputGroupControlClassName)} />
        <InputGroupAddon align="inline-end">
          {/* Its name stays: `aria-pressed` says whether the password shows. */}
          <Tooltip>
            <TooltipTrigger
              render={
                <PasswordInputToggle
                  aria-label="Mostrar contraseña"
                  className={cn(
                    buttonVariants({ size: "icon-xs", variant: "ghost" }),
                    inputGroupButtonVariants({ size: "icon-xs" }),
                  )}
                >
                  {({ visible }) =>
                    visible ? <EyeIcon aria-hidden="true" /> : <EyeOffIcon aria-hidden="true" />
                  }
                </PasswordInputToggle>
              }
            />
            <TooltipContent>Mostrar contraseña</TooltipContent>
          </Tooltip>
        </InputGroupAddon>
      </InputGroup>
    </PasswordInputPart>
  );
}
