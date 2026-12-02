package com.aidecor.auth;

import jakarta.persistence.*;

@Entity
@Table(name = "furniture_owner_profiles")
public class FurnitureOwnerProfile {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @OneToOne(optional = false) @JoinColumn(name = "user_id", nullable = false, unique = true) private AppUser user;
    @Column(nullable = false) private String storeName;
    @Column(length = 1000) private String businessAddress = "";
    private String contactNumber = "";
    @Column(length = 2000) private String businessDescription = "";
    protected FurnitureOwnerProfile() {}
    public FurnitureOwnerProfile(AppUser user, String storeName, String businessAddress, String contactNumber, String businessDescription) { this.user = user; this.storeName = storeName; this.businessAddress = businessAddress; this.contactNumber = contactNumber; this.businessDescription = businessDescription; }
    public Long getId() { return id; }
    public AppUser getUser() { return user; }
    public String getStoreName() { return storeName; }
    public String getBusinessAddress() { return businessAddress; }
    public String getContactNumber() { return contactNumber; }
    public String getBusinessDescription() { return businessDescription; }
    public void update(String storeName, String address, String phone, String description) { this.storeName = storeName; this.businessAddress = address; this.contactNumber = phone; this.businessDescription = description; }
}
