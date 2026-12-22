import "dotenv/config";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { GitHubInstallation } from "../models/GitHub.js";
import { checkGitHubApp, verifyInstallation } from "../services/github.service.js";

async function main() {
  const [command, userOrId, installation, confirmation] = process.argv.slice(2);
  if (command === "check") {
    const id = userOrId ? Number(userOrId) : undefined;
    if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) throw new Error("Invalid installation ID");
    console.log(await checkGitHubApp(id));
    return;
  }
  if (!["list", "approve", "remove-legacy-tokens"].includes(command || "")) {
    throw new Error("Use check [installationId], list, approve <userId> <installationId> --confirm-ownership, or remove-legacy-tokens --confirm");
  }
  await mongoose.connect(env.MONGODB_URI);
  try {
    if (command === "list") {
      const pending = await GitHubInstallation.find({ status: "pending" })
        .select("userId installationId accountLogin accountType createdAt").lean();
      console.log(pending);
      return;
    }
    if (command === "remove-legacy-tokens") {
      if (userOrId !== "--confirm") throw new Error("Pass --confirm to remove obsolete OAuth token fields");
      const result = await GitHubInstallation.collection.updateMany({}, { $unset: { encryptedUserToken: "", tokenExpiresAt: "" } });
      console.log("Legacy token fields removed from", result.modifiedCount, "records");
      return;
    }
    const id = Number(installation);
    if (!userOrId || !mongoose.isValidObjectId(userOrId) || !Number.isSafeInteger(id) || id <= 0 || confirmation !== "--confirm-ownership") {
      throw new Error("Use approve <userId> <installationId> --confirm-ownership after independently verifying ownership");
    }
    const details = await verifyInstallation(id);
    await GitHubInstallation.createIndexes();
    const claimed = await GitHubInstallation.findOne({ installationId: id, status: "active", verifiedAt: { $type: "date" } });
    if (claimed && String(claimed.userId) !== userOrId) throw new Error("Installation is already assigned");
    const approved = await GitHubInstallation.findOneAndUpdate(
      { userId: userOrId, installationId: id, status: "pending" },
      { ...details, status: "active", verifiedAt: new Date() },
      { returnDocument: "after", runValidators: true }
    );
    if (!approved) throw new Error("No pending installation claim for this user");
    console.log("Installation approved for the specified Aether user.");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  // Avoid printing request objects, credentials, connection strings or private keys.
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
  const cause = error instanceof Error && error.cause && typeof error.cause === "object" && "code" in error.cause
    ? String(error.cause.code) : "";
  console.error(status ? "GitHub request failed with HTTP " + status
    : cause ? "Connection failed (" + cause + ")" : "Configuration, GitHub or database request failed");
  process.exitCode = 1;
});

