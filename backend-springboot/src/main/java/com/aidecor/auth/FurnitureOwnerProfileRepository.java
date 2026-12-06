package com.aidecor.auth;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
public interface FurnitureOwnerProfileRepository extends JpaRepository<FurnitureOwnerProfile, Long> { Optional<FurnitureOwnerProfile> findByUserId(Long userId); }
