// The API's types, by the names the app uses: all generated from the backend's own
// schema (schema.d.ts, from server/openapi.json: tools/api-types.sh), none written
// here by hand. A change on the server shows up as a type error where it matters.
import type { components, paths } from './schema';

type Schemas = components['schemas'];

/** The JSON answer of an operation (its 200 or 201), for those without a named model. */
export type Answer<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
	responses: infer R;
}
	? R extends { 200: { content: { 'application/json': infer T } } }
		? T
		: R extends { 201: { content: { 'application/json': infer T } } }
			? T
			: never
	: never;

export type ApiErrorBody = Schemas['ApiError'];

// Accounts
export type User = Schemas['UserOut'];
export type UserRow = Schemas['UserRow'];
export type Role = Schemas['RoleOut'];
export type Invite = Schemas['InviteOut'];
export type NewUser = Schemas['CreateIn'];
export type RoleChange = Schemas['RoleIn'];
export type Group = Schemas['GroupOut'];
export type NewGroup = Schemas['GroupIn'];
export type UserGroups = Schemas['UserGroupsIn'];
export type Entitlement = Schemas['EntitlementOut'];
/** One row of the matrix: which entitlements a group gives. */
export type GroupEntitlements = Schemas['GroupEntitlements'];
export type Credentials = Schemas['LoginIn'];
export type PasswordChange = Schemas['PasswordIn'];
export type TotpConfirm = Schemas['TotpConfirmIn'];
export type SetupComplete = Schemas['SetupCompleteIn'];
export type RegisterComplete = Schemas['RegisterCompleteIn'];
/** A new TOTP secret, its otpauth: URI and QR code (nothing stored yet). */
export type TotpEnrollment = Answer<'/api/profile/totp', 'post'>;
export type About = Schemas['AboutOut'];

// Comments
export type Comment = Schemas['CommentOut'];
export type CommentIn = Schemas['CommentIn'];

// Uploads and annotations
export type Performer = Schemas['Performer'];
/** A tag and its rule: fixed values, a pattern, free text or none (names in the request's language). */
export type Tag = Schemas['Tag'];
/** A tag set on a video or segment: a fixed value's ID, or the text as typed. */
export type TagIn = Schemas['TagIn'];
/** A copyright a video or a book falls under, named and explained (in the request's language). */
export type Copyright = Schemas['Copyright'];
export type SegmentIn = Schemas['SegmentIn'];
export type Submit = Schemas['SubmitIn'];
export type UploadStatus = Schemas['UploadStatus'];
export type UploadLimits = Schemas['UploadLimits'];

// Video management
export type VideoRow = Schemas['VideoOut'];
/** A segment as the server keeps it: with its ID once saved. */
export type SavedSegment = Schemas['AnnotatedSegment'];
export type Annotations = Schemas['Annotations'];
export type AnnotationsOut = Schemas['AnnotationsOut'];

// Books
/** A book's reference: one CSL-JSON item (absent fields: missing or null). */
export type Reference = Schemas['Reference'];
export type ReferenceName = Schemas['Name'];
export type ReferenceDate = Schemas['Date'];
export type BookIn = Schemas['BookIn'];
export type BookRow = Schemas['BookOut'];
export type BookEdit = Schemas['BookEditIn'];
export type BookText = Schemas['BookTextIn'];
/** An annotation of a book's page, as the server keeps it (`target`: the PDF annotation, JSON text). */
export type BookAnnotation = Schemas['AnnotationOut'];
export type BookAnnotationIn = Schemas['AnnotationIn'];
export type BookAnnotationChange = Schemas['AnnotationChange'];
/** An annotation about a technique, as its page shows it (book_id: book managers only). */
export type TechniqueNote = Schemas['TechniqueNoteOut'];

// Options
/** A tag as the Options page edits it: names in every language, how often it is used. */
export type TagDefinition = Schemas['TagDefinition'];
export type TagDefinitionIn = Schemas['TagDefinitionIn'];
export type TagValueDefinition = Schemas['TagValueDefinition'];
export type TagValueIn = Schemas['TagValueIn'];
export type SearchHits = Schemas['SearchOut'];

// Catalogue entries proposed with "Other" (the technique picker), resolved on the Options page.
export type ProposalIn = Schemas['ProposalIn'];
export type ProposalStep = Schemas['Step'];
export type ProposalOut = Schemas['ProposalOut'];
/** An entry created by a proposal, as the catalogue snapshot has it. */
export type CreatedEntry = Schemas['Created'];
export type ProposedEntry = Schemas['ProposedEntry'];
export type ProposedKind = ProposedEntry['kind'];
export type EntryEdit = Schemas['EntryEdit'];
