import React from "react";

import { BackupAction } from "@entrypoints/core/backup/messages";
import { canPickFolder } from "@entrypoints/core/backup/folderHandle";

import { AllowDownloads } from "./AllowDownloads";
import { ChooseFolder } from "./ChooseFolder";
import { LoadBackup } from "./LoadBackup";

interface BackupPageProps {
  /** What the launcher asked for */
  action: BackupAction;
}

/** The small backup window the launcher opens */
export const BackupPage = ({ action }: BackupPageProps) => (
  <main className="min-h-screen bg-white p-5 text-gray-800">
    {action === BackupAction.LOAD ? (
      <LoadBackup />
    ) : canPickFolder() ? (
      <ChooseFolder action={action} />
    ) : (
      <AllowDownloads action={action} />
    )}
  </main>
);
