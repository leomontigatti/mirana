import { Button as ButtonPart } from "@ui-sdk/react/button";

/** A record's name in its list, for one that opens in a dialog: a button, or plain text for whoever may not open it. */
export const RecordName = (props: { name: string; onOpen?: () => void }) =>
  props.onOpen ? (
    <ButtonPart
      onClick={props.onOpen}
      className="text-start font-medium underline-offset-4 hover:underline"
    >
      {props.name}
    </ButtonPart>
  ) : (
    <span className="font-medium">{props.name}</span>
  );
