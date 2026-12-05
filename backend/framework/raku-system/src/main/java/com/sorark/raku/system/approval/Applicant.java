package com.sorark.raku.system.approval;

import java.util.UUID;

/** 申请人（登录用户）。 */
public record Applicant(UUID userId, String name) {}
