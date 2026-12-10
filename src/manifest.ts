import { fail, HighTexImportError } from "./errors.js";
import { object, string, stringList } from "./validation.js";
import { readProfile } from "./profile.js";
import type { HighTexManifest, ManifestV2 } from "./types.js";

export function readManifest(value: unknown, v2Only: true): ManifestV2;
export function readManifest(value: unknown): HighTexManifest;
export function readManifest(value: unknown, v2Only = false): HighTexManifest {
  try {
    const raw = object(value, "manifest.json");
    const version = raw.schema_version ?? raw.version;
    if (
      (version !== 2 && (v2Only || version !== 3)) ||
      (raw.schema_version !== undefined && raw.schema_version !== version) ||
      (raw.version !== undefined && raw.version !== version)
    )
      fail(
        "unsupported_version",
        v2Only ? "Only HighTex v2 is supported" : "Only HighTex v2 and v3 are supported",
        "manifest.json",
      );
    if (raw.format !== undefined && raw.format !== "json")
      fail(
        "unsupported_format",
        "Only JSON chapter content is supported",
        "manifest.json.format",
      );
    const doc = object(raw.document, "manifest.json.document");
    const id = string(doc.id, "manifest.json.document.id");
    if (!id.trim())
      fail(
        "invalid_manifest",
        "Document ID must not be empty",
        "manifest.json.document.id",
      );
    const manifest: ManifestV2 = {
      schema_version: 2,
      format: "json",
      document: { id },
    };
    if (raw.version === 2) manifest.version = 2;
    if (doc.category !== undefined)
      manifest.document.category = string(
        doc.category,
        "manifest.json.document.category",
      );
    if (doc.title !== undefined) {
      const title = object(doc.title, "manifest.json.document.title");
      manifest.document.title = {};
      for (const language of ["id", "en"] as const)
        if (title[language] !== undefined)
          manifest.document.title[language] = string(
            title[language],
            `manifest.json.document.title.${language}`,
          );
    }
    if (doc.keywords !== undefined) {
      const keywords = object(doc.keywords, "manifest.json.document.keywords");
      manifest.document.keywords = {};
      for (const language of ["id", "en"] as const)
        if (keywords[language] !== undefined)
          manifest.document.keywords[language] = stringList(
            keywords[language],
            `manifest.json.document.keywords.${language}`,
          );
    }
    const profile = readProfile(raw.profile, "manifest.json.profile");
    if (profile) manifest.profile = profile;
    if (version === 2) return manifest;

    const path = "manifest.json.document.categoryFormat";
    const category = manifest.document.category;
    if (!category || !/^[1-9][0-9]*$/.test(category) || !Number.isSafeInteger(Number(category)))
      fail("invalid_manifest", "A positive numeric category ID is required", "manifest.json.document.category");
    const revision = object(doc.categoryFormat, path);
    const resourceVersion = string(revision.resourceVersion, `${path}.resourceVersion`);
    const digest = string(revision.digest, `${path}.digest`);
    if (resourceVersion.length > 64 || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*)?$/.test(resourceVersion))
      fail("invalid_manifest", "Invalid HXC resource version", `${path}.resourceVersion`);
    if (!/^[a-f0-9]{64}$/.test(digest))
      fail("invalid_manifest", "Invalid HXC SHA-256 digest", `${path}.digest`);

    const { version: _version, ...base } = manifest;
    return {
      ...base,
      schema_version: 3,
      ...(raw.version === 3 && { version: 3 }),
      document: { ...manifest.document, category, categoryFormat: { resourceVersion, digest } },
    };
  } catch (error) {
    if (error instanceof HighTexImportError && error.code === "invalid_content")
      fail("invalid_manifest", error.message, error.path);
    throw error;
  }
}
