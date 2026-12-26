import { type RefObject, useRef } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export interface Question {
  title: string;
  body: string;
  action: string;
  run(): void;
}

interface ConfirmProps {
  question: Question | null;
  fallback: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

export function Confirm({ question, fallback, onClose }: ConfirmProps) {
  const opener = useRef<HTMLElement | null>(null);
  const shown = useRef(question);
  if (question) shown.current = question;

  return (
    <AlertDialog open={question !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent
        onOpenAutoFocus={() => {
          opener.current = document.activeElement as HTMLElement | null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = opener.current?.isConnected ? opener.current : fallback.current;
          target?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{shown.current?.title}</AlertDialogTitle>
          <AlertDialogDescription>{shown.current?.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => question?.run()}>{shown.current?.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
