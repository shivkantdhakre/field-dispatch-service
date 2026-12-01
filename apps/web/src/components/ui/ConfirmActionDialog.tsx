'use client';

import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './Button';
import { ModalDialog } from './ModalDialog';

interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'warning' | 'success';
  isBusy?: boolean;
  onConfirm: () => void;
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'warning',
  isBusy = false,
  onConfirm,
}: ConfirmActionDialogProps) {
  const isWarning = tone === 'warning';

  return (
    <ModalDialog
      open={open}
      onOpenChange={(next) => {
        if (!isBusy) onOpenChange(next);
      }}
      ariaLabel={title}
      title={title}
      maxWidthClassName="max-w-md"
    >
      <div className="p-6">
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              isWarning
                ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
            }`}
          >
            {isWarning ? (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-[#0F172A]">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
          <Button
            variant="secondary"
            size="md"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={isWarning ? 'warning' : 'success'}
            size="md"
            disabled={isBusy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
