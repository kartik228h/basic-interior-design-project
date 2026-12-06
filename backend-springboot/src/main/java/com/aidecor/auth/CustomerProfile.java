package com.aidecor.auth;

import jakarta.persistence.*;

@Entity
@Table(name = "customer_profiles")
public class CustomerProfile {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @OneToOne(optional = false) @JoinColumn(name = "user_id", nullable = false, unique = true) private AppUser user;
    @Column(length = 2000) private String preferences = "";
    @Column(length = 1000) private String address = "";
    protected CustomerProfile() {}
    public CustomerProfile(AppUser user) { this.user = user; }
    public Long getId() { return id; }
    public String getPreferences() { return preferences; }
    public String getAddress() { return address; }
    public void update(String preferences, String address) { this.preferences = preferences == null ? "" : preferences; this.address = address == null ? "" : address; }
}
