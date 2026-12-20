import api from "./api.client";
import type { CertificateDomain } from "@/lib/constants/certificate-domains";
import type { TemplateField } from "@/lib/certificate-layout";

// Generating a certificate renders an image (headless Chromium for HTML templates)
// and uploads it; a cold start can exceed the default 30s client timeout, which made
// the admin see an error even though the certificate was issued.
const GENERATION_TIMEOUT_MS = 120_000;

export interface CertificateRequest {
  _id: string;
  // null when the user account was deleted
  userId: {
    _id: string;
    name?: string;
    email?: string;
    identifier?: string;
  } | null;
  domain: CertificateDomain;
  institutionName?: string | null;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  adminId?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Certificate {
  _id: string;
  // populated by GET /admin/certificates/issued (null if the user was deleted)
  userId: { _id: string; name?: string; email?: string; identifier?: string } | string | null;
  domain: CertificateDomain;
  domainCode: string;
  certificateId: string;
  certificateNumber: string;
  fileUrl: string;
  qrUrl: string;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface IssueDirectDto {
  email: string;
  domain: CertificateDomain;
  overrideName?: string;
  overrideInstitution?: string;
}

export type CertificateTemplateMode = "default" | "image" | "html";

export interface CertificateTemplate {
  _id: string;
  name: string;
  mode: CertificateTemplateMode;
  backgroundImageUrl?: string | null;
  imageWidth?: number;
  imageHeight?: number;
  fields?: TemplateField[];
  htmlTemplate?: string | null;
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateCertificateTemplateDto {
  name: string;
  mode: CertificateTemplateMode;
  backgroundImageBase64?: string;
  htmlTemplate?: string;
  fields?: TemplateField[];
}

export interface UpdateCertificateTemplateDto {
  name?: string;
  fields?: TemplateField[];
  backgroundImageBase64?: string;
}

class CertificateService {
  /**
   * User: Submit a certificate request
   */
  async requestCertificate(domain: string) {
    try {
      const response = await api.post("/certificates/request", { domain });
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * User: Get my issued certificates
   */
  async getMyCertificates() {
    try {
      const response = await api.get("/certificates/my");
      return response.data.data || [];
    } catch (error) {
      throw error;
    }
  }

  /**
   * User: Get my certificate requests
   */
  async getMyCertificateRequests() {
    try {
      const response = await api.get("/certificates/my/requests");
      return response.data.data || [];
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Get all certificate requests (filterable by status)
   */
  async getAllCertificateRequests(status?: string) {
    try {
      const params = status ? { status } : {};
      const response = await api.get("/admin/certificates/requests", { params });
      return response.data.data || [];
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Approve a certificate request
   */
  async approveCertificateRequest(requestId: string) {
    try {
      const response = await api.post(
        `/admin/certificates/${requestId}/approve`,
        undefined,
        { timeout: GENERATION_TIMEOUT_MS }
      );
      return response.data.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Reject a certificate request
   */
  async rejectCertificateRequest(
    requestId: string,
    rejectionReason?: string
  ) {
    try {
      const response = await api.post(
        `/admin/certificates/${requestId}/reject`,
        { rejectionReason }
      );
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Directly issue a certificate for a user
   */
  async issueDirectCertificate(dto: IssueDirectDto) {
    try {
      const response = await api.post("/admin/certificates/issue-direct", dto, {
        timeout: GENERATION_TIMEOUT_MS,
      });
      return response.data.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Public: Verify a certificate by its public ID
   */
  async verifyCertificate(certificateId: string) {
    try {
      const response = await api.get(`/archive/${certificateId}`);
      return response.data.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Get all issued certificates
   */
  async getAllIssuedCertificates() {
    try {
      const response = await api.get("/admin/certificates/issued");
      return response.data.data || [];
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Re-send the certificate email to its owner
   */
  async resendCertificateEmail(certificateId: string) {
    const response = await api.post(`/admin/certificates/${certificateId}/resend-email`);
    return response.data as { success: boolean; message: string };
  }

  /**
   * Admin: Create a certificate template
   */
  async createCertificateTemplate(dto: CreateCertificateTemplateDto) {
    try {
      const response = await api.post("/admin/certificate-templates", dto);
      return response.data.data as CertificateTemplate;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: List certificate templates
   */
  async listCertificateTemplates() {
    try {
      const response = await api.get("/admin/certificate-templates");
      return response.data.data || [];
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Get a certificate template by id
   */
  async getCertificateTemplateById(id: string) {
    try {
      const response = await api.get(`/admin/certificate-templates/${id}`);
      return response.data.data as CertificateTemplate;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Update a template (name, field layout, background image)
   */
  async updateCertificateTemplate(id: string, dto: UpdateCertificateTemplateDto) {
    const response = await api.put(`/admin/certificate-templates/${id}`, dto);
    return response.data.data as CertificateTemplate;
  }

  /**
   * Admin: Render a real preview PNG (sample learner) – pass fields to preview unsaved changes
   */
  async previewCertificateTemplate(id: string, fields?: TemplateField[]) {
    const response = await api.post(
      `/admin/certificate-templates/${id}/preview`,
      { fields },
      { timeout: GENERATION_TIMEOUT_MS }
    );
    return response.data.data.imageDataUrl as string;
  }

  /**
   * Admin: Activate a certificate template
   */
  async activateCertificateTemplate(id: string) {
    try {
      const response = await api.put(`/admin/certificate-templates/${id}/activate`);
      return response.data.data as CertificateTemplate;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Reset all templates to built-in default SVG
   */
  async resetDefaultCertificateTemplate() {
    try {
      const response = await api.put("/admin/certificate-templates/reset-default");
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Admin: Delete a certificate template
   */
  async deleteCertificateTemplate(id: string) {
    try {
      const response = await api.delete(`/admin/certificate-templates/${id}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  }
}

export const certificateService = new CertificateService();
