package com.aidecor.auth;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
public interface DesignerProfileRepository extends JpaRepository<DesignerProfile, Long> { Optional<DesignerProfile> findByUserId(Long userId); }
