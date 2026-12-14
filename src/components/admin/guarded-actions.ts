"use client";
import * as actions from "@/actions/admin";
import { withReauth } from "@/components/admin/reauth";

/**
 * Actions de l'administration côté interface : identiques aux Server Actions, mais une action sensible refusée faute
 * d'authentification récente ouvre la ressaisie du mot de passe puis se relance d'elle-même.
 */
export const changePlanAction = withReauth(actions.changePlanAction);
export const suspendAccountAction = withReauth(actions.suspendAccountAction);
export const reactivateAccountAction = withReauth(actions.reactivateAccountAction);
export const verifyEmailAction = withReauth(actions.verifyEmailAction);
export const issueResetLinkAction = withReauth(actions.issueResetLinkAction);
export const revokeSessionsAction = withReauth(actions.revokeSessionsAction);
export const deleteAccountAction = withReauth(actions.deleteAccountAction);
export const moderateQuizAction = withReauth(actions.moderateQuizAction);
export const updateSettingsAction = withReauth(actions.updateSettingsAction);
export const updatePlanAction = withReauth(actions.updatePlanAction);
export const resetPlanAction = withReauth(actions.resetPlanAction);
export const inviteCollaboratorAction = withReauth(actions.inviteCollaboratorAction);
export const resendInvitationAction = withReauth(actions.resendInvitationAction);
export const changeMemberRoleAction = withReauth(actions.changeMemberRoleAction);
export const setMemberAccessAction = withReauth(actions.setMemberAccessAction);
export const removeCollaboratorAction = withReauth(actions.removeCollaboratorAction);
export const resetDemoAction = withReauth(actions.resetDemoAction);
