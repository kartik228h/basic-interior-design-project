package com.aidecor.auth;

import jakarta.persistence.*;

@Entity
@Table(name = "designer_profiles")
public class DesignerProfile {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @OneToOne(optional = false) @JoinColumn(name = "user_id", nullable = false, unique = true) private AppUser user;
    private String specialization = "";
    private int experience;
    @Column(length = 2000) private String qualifications = "";
    @Column(length = 8000) private String portfolio = "[]";
    @Column(length = 1000) private String contactDetails = "";
    private String profileImage = "";
    protected DesignerProfile() {}
    public DesignerProfile(AppUser user, String specialization, int experience, String qualifications, String contactDetails) { this.user = user; this.specialization = specialization; this.experience = experience; this.qualifications = qualifications; this.contactDetails = contactDetails; }
    public Long getId() { return id; }
    public AppUser getUser() { return user; }
    public String getSpecialization() { return specialization; }
    public int getExperience() { return experience; }
    public String getQualifications() { return qualifications; }
    public String getPortfolio() { return portfolio; }
    public String getContactDetails() { return contactDetails; }
    public String getProfileImage() { return profileImage; }
    public void update(String specialization, int experience, String qualifications, String contactDetails, String profileImage) { this.specialization = specialization; this.experience = experience; this.qualifications = qualifications; this.contactDetails = contactDetails; if (profileImage != null && !profileImage.isBlank()) this.profileImage = profileImage; }
    public void portfolio(String json) { this.portfolio = json; }
}
