package org.example.rurallands.property;

import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(PropertyController.class)
class PropertyControllerTest {

    static final org.springframework.test.web.servlet.request.RequestPostProcessor LANDOWNER = jwt()
            .jwt(j -> j.subject("landowner-sub"))
            .authorities(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_LANDOWNER"));

    @Autowired MockMvc mvc;
    @MockitoBean PropertyService service;

    @Test
    void invalidRequestReturnsProblemDetail() throws Exception {
        mvc.perform(post("/api/properties").with(csrf()).with(LANDOWNER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"","areaHectares":-1,"latitude":95,"longitude":0,"cropType":"Olive"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.title").exists());
    }

    @Test
    void unknownIdReturns404ProblemDetail() throws Exception {
        var id = UUID.randomUUID();
        when(service.get(eq(id), any())).thenThrow(new PropertyNotFoundException(id));

        mvc.perform(get("/api/properties/" + id).with(LANDOWNER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void invalidUpdateReturns400() throws Exception {
        mvc.perform(put("/api/properties/" + UUID.randomUUID()).with(csrf()).with(LANDOWNER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"areaHectares":0,"latitude":95,"longitude":0,"cropType":""}"""))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updatingADecidedPropertyReturns409() throws Exception {
        var id = UUID.randomUUID();
        when(service.update(eq(id), any(), any())).thenThrow(new PropertyNotEditableException(id));

        mvc.perform(put("/api/properties/" + id).with(csrf()).with(LANDOWNER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"areaHectares":2,"latitude":38,"longitude":-9,"cropType":"Olive"}"""))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
    }
}
