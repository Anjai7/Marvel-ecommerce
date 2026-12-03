import { useEffect, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input } from "../ui";

/**
 * Small, local-only WhatsApp composer. No message is sent by this app: it
 * opens WhatsApp with a prefilled, editable message in the admin's browser.
 */
export default function WhatsAppComposer({
  open,
  onClose,
  defaultMessage = "",
  title = "WhatsApp message",
}) {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState(defaultMessage);

  useEffect(() => {
    if (open) setMessage(defaultMessage);
  }, [open, defaultMessage]);

  const digits = phone.replace(/[^0-9]/g, "");
  const link = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message || " ")}` : "";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="whatsapp-composer">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Enter the recipient&apos;s phone number with country code, then review or edit the message
          before opening WhatsApp. Nothing is sent automatically.
        </DialogDescription>
        <label className="whatsapp-field-label" htmlFor="whatsapp-phone">
          Phone number (with country code)
        </label>
        <Input
          id="whatsapp-phone"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="919876543210"
          inputMode="tel"
        />
        <label className="whatsapp-field-label" htmlFor="whatsapp-message">
          Message
        </label>
        <textarea
          id="whatsapp-message"
          className="whatsapp-message-input"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={5}
        />
        <div className="whatsapp-composer-actions">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!digits}
            onClick={() => window.open(link, "_blank", "noopener,noreferrer")}
          >
            Open WhatsApp
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
